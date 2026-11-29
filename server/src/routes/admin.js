/**
 * Admin routes (Project.md §7.1, §7.4, §11)
 * GET  /admin/requests            → {items: [PetReview]} — คิวตรวจหลักฐานเจ้าของ + ทะเบียนที่ดูแล
 * POST /admin/requests/:id/review → รับรองเจ้าของ ({evidenceDigest}) หรือ suspend ({})
 * GET  /admin/disputes            → {items: [...]} คิวข้อพิพาท
 * POST /admin/disputes/:id/review → คัดกรองข้อพิพาท (accept → UNDERREVIEW / reject → REJECTED)
 * POST /admin/proposals/prepare   → {proposalId, reasonDigest} สำหรับคณะกรรมการ
 * role: REVIEWER (requests, disputes) / COMMITTEE (proposals) — จาก DB เท่านั้น
 */
const express = require('express');
const { z } = require('zod');
const { AppError, asyncHandler } = require('../lib/errors');
const { authenticate } = require('../lib/session');
const { bundleDigestOf, randomNonce, sha256Bytes32, canonicalJson } = require('../lib/digest');

const ownershipReviewSchema = z.object({
  action: z.literal('verifyOwnership').optional(), // ไม่ส่ง action = รับรองเจ้าของ
  reviewed: z.boolean(),
  notes: z.string().trim().max(2000).optional(),
});

const suspendSchema = z.object({
  action: z.literal('suspendRegistration'),
  suspended: z.boolean(),
  notes: z.string().trim().max(2000).min(1), // suspend ต้องมีเหตุผล (Project.md §7.4)
});

const disputeReviewSchema = z.object({
  accept: z.boolean(),
  notes: z.string().trim().max(2000).optional(),
});

const RESOLUTION_OUTCOMES = ['RejectClaim', 'ChangeHolder', 'MarkUnresolved'];
const GOV_ACTIONS = ['ReplaceCommitteeSeat', 'RevokeAnimalVerification'];

const prepareSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('resolution'),
    id: z.string().min(1), // disputeId
    outcome: z.number().int().min(0).max(2), // RejectClaim=0, ChangeHolder=1, MarkUnresolved=2
    notes: z.string().trim().max(2000).optional(),
  }),
  z.object({
    type: z.literal('governance'),
    action: z.number().int().min(0).max(1), // ReplaceCommitteeSeat=0, RevokeAnimalVerification=1
    address: z.string().regex(/^0x[0-9a-fA-F]{40}$/).optional(),
    seat: z.number().int().min(0).max(2).optional(),
    notes: z.string().trim().max(2000).optional(),
  }),
]);

module.exports = function adminRoutes(ctx) {
  const { db } = ctx;
  const router = express.Router();

  router.get('/admin/requests', authenticate({ required: true, roles: ['REVIEWER'] }), asyncHandler(async (req, res) => {
    const pets = await db.pet.findMany({
      include: { owner: { select: { walletAddress: true } }, microchips: true, evidence: true, verifications: true, cards: true },
      orderBy: { createdAt: 'desc' },
    });
    const { toPetReview } = require('./vet');
    res.json({ items: pets.map(toPetReview) });
  }));

  router.post('/admin/requests/:id/review', authenticate({ required: true, roles: ['REVIEWER'] }), asyncHandler(async (req, res) => {
    const pet = await db.pet.findUnique({
      where: { id: req.params.id },
      include: { owner: { select: { walletAddress: true } }, evidence: true, verifications: true },
    });
    if (!pet) throw new AppError(404, 'not_found', 'pet not found');

    // suspend เป็นกรณีแยก ต้องมีเหตุผล (เก็บภายใน ไม่ขึ้น chain)
    if (req.body && req.body.action === 'suspendRegistration') {
      const susp = suspendSchema.safeParse(req.body);
      if (!susp.success) {
        throw new AppError(422, 'invalid_review', 'suspend payload invalid (suspended + notes required)', susp.error.flatten().fieldErrors);
      }
      await db.verification.create({
        data: { petId: pet.id, verifierId: req.auth.userId, type: 'SUSPENSION', decision: susp.data.suspended ? 'SUSPENDED' : 'REINSTATED', notes: susp.data.notes },
      });
      return res.json({});
    }

    const parsed = ownershipReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(422, 'invalid_review', 'review payload invalid', parsed.error.flatten().fieldErrors);
    }
    const data = parsed.data;

    if (!data.reviewed) {
      throw new AppError(422, 'review_incomplete', 'reviewed must be true to certify ownership evidence');
    }
    const already = pet.verifications.filter((v) => v.type === 'OWNERSHIP' && v.decision === 'APPROVED');
    if (already.length) {
      throw new AppError(409, 'already_verified', 'ownership already certified for this pet');
    }
    const verification = await db.verification.create({
      data: { petId: pet.id, verifierId: req.auth.userId, type: 'OWNERSHIP', decision: 'APPROVED', notes: data.notes || null },
    });
    const evidence = await db.evidence.findMany({ where: { petId: pet.id }, select: { id: true, digest: true } });
    const evidenceDigest = bundleDigestOf(evidence, verification.id);
    res.json({
      evidenceDigest,
      verificationId: verification.id,
      nextStep: 'verifyOwnership(petId, evidenceDigest) then issueCard(petId) on-chain by reviewer wallet',
    });
  }));

  router.get('/admin/disputes', authenticate({ required: true, roles: ['REVIEWER', 'COMMITTEE'] }), asyncHandler(async (req, res) => {
    const disputes = await db.dispute.findMany({
      include: {
        claimant: { select: { walletAddress: true } },
        pet: { select: { onchainId: true, ownerId: true } },
        evidence: true,
        votes: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({
      items: disputes.map((d) => ({
        id: d.id,
        petId: d.petId,
        onchainPetId: d.pet && d.pet.onchainId !== null ? d.pet.onchainId.toString() : null,
        claimant: d.claimant.walletAddress,
        status: d.status,
        evidence: (d.evidence || []).map((e) => ({ id: e.id, type: e.type, digest: e.digest })),
        votes: d.votes.map((v) => ({ reviewerId: v.reviewerId, proposalId: v.proposalId, decision: v.decision })),
        createdAt: d.createdAt.toISOString(),
      })),
    });
  }));

  router.post('/admin/disputes/:id/review', authenticate({ required: true, roles: ['REVIEWER'] }), asyncHandler(async (req, res) => {
    const parsed = disputeReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(422, 'invalid_review', 'body must be {accept, notes?}', parsed.error.flatten().fieldErrors);
    }
    const dispute = await db.dispute.findUnique({ where: { id: req.params.id } });
    if (!dispute) throw new AppError(404, 'not_found', 'dispute not found');
    // คัดกรองได้เฉพาะระยะ SUBMITTED — กันคำร้องเปล่าระงับทะเบียน (Project.md §6)
    if (dispute.status !== 'SUBMITTED') {
      throw new AppError(409, 'already_reviewed', `dispute is already ${dispute.status}`);
    }
    const next = parsed.data.accept ? 'UNDERREVIEW' : 'REJECTED';
    await db.dispute.update({ where: { id: dispute.id }, data: { status: next } });
    res.json({ status: next });
  }));

  /**
   * เตรียม proposal — API เตรียมข้อมูลเท่านั้น ไม่ตัดสินอะไรบน chain
   * บันทึก vote ของผู้เสนอ (unique per dispute+reviewer+proposal → โหวตซ้ำได้ 409)
   */
  router.post('/admin/proposals/prepare', authenticate({ required: true, roles: ['COMMITTEE'] }), asyncHandler(async (req, res) => {
    const parsed = prepareSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(422, 'invalid_proposal', 'proposal payload invalid', parsed.error.flatten().fieldErrors);
    }
    const data = parsed.data;
    const nonce = randomNonce(8);

    if (data.type === 'resolution') {
      const dispute = await db.dispute.findUnique({ where: { id: data.id }, include: { evidence: true } });
      if (!dispute) throw new AppError(404, 'not_found', 'dispute not found');
      if (dispute.status !== 'UNDERREVIEW') {
        throw new AppError(409, 'not_under_review', 'dispute must be UNDERREVIEW before proposing resolution');
      }
      const reasonDigest = bundleDigestOf(
        (dispute.evidence || []).map((e) => ({ id: e.id, digest: e.digest })),
        `${dispute.id}:${data.outcome}:${nonce}`
      );
      const proposalId = sha256Bytes32(
        canonicalJson({ type: 'resolution', disputeId: dispute.id, outcome: data.outcome, nonce })
      );
      // ผู้เสนอต้องโหวตด้วยเช่นเดียวกับกรรมการอื่น (docs/vet-admin-integration.md)
      await db.disputeVote.create({
        data: { disputeId: dispute.id, reviewerId: req.auth.userId, proposalId, decision: String(data.outcome) },
      });
      return res.json({ proposalId, reasonDigest, outcomeName: RESOLUTION_OUTCOMES[data.outcome], disputeId: dispute.id, approvals: 1 });
    }

    // governance
    if (data.action === 0 && (data.address === undefined || data.seat === undefined)) {
      throw new AppError(422, 'invalid_proposal', 'ReplaceCommitteeSeat requires address and seat (0-2)');
    }
    const reasonDigest = sha256Bytes32(canonicalJson({ type: 'governance', ...data, nonce }));
    const proposalId = sha256Bytes32(canonicalJson({ type: 'governance', action: data.action, address: data.address ?? null, seat: data.seat ?? null, nonce }));
    res.json({ proposalId, reasonDigest, actionName: GOV_ACTIONS[data.action] });
  }));

  return router;
};
