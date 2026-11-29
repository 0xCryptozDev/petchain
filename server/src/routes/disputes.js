/**
 * Dispute routes (Project.md §7.4, §11)
 * POST /disputes             → ยื่นคำร้อง (SUBMITTED) — ไม่ freeze ทะเบียนเอง
 * GET  /disputes/:id         → ผู้เกี่ยวข้อง/ผู้รับรองเท่านั้น
 * POST /disputes/:id/evidence → คู่กรณีส่งหลักฐานเพิ่ม
 */
const express = require('express');
const { z } = require('zod');
const { AppError, asyncHandler } = require('../lib/errors');
const { authenticate } = require('../lib/session');
const { assertEvidenceFile, saveEvidence } = require('../lib/evidence-store');
const { evidenceDigestOf, sha256Hex, randomNonce, bundleDigestOf } = require('../lib/digest');

const PRIVILEGED = ['VET', 'REVIEWER', 'COMMITTEE'];

const disputeBodySchema = z.object({
  petId: z.string().min(1),
  reason: z.string().trim().min(10).max(2000),
  evidenceIds: z.array(z.string()).max(10).optional(),
});

const disputeEvidenceSchema = z.object({
  fileBase64: z.string(),
  mimeType: z.string(),
  fileName: z.string().trim().max(200).optional(),
  type: z.enum(['ADOPTION', 'PURCHASE', 'MEDICAL', 'CHIP_IMPLANT', 'OTHER']).default('OTHER'),
});

function serializeDispute(d) {
  return {
    id: d.id,
    petId: d.petId,
    onchainPetId: d.pet && d.pet.onchainId !== null ? d.pet.onchainId.toString() : null,
    claimant: d.claimant ? d.claimant.walletAddress : undefined,
    status: d.status,
    evidence: (d.evidence || []).map((e) => ({ id: e.id, type: e.type, digest: e.digest, fileName: e.fileName })),
    createdAt: d.createdAt.toISOString(),
  };
}

const DISPUTE_INCLUDE = {
  claimant: { select: { walletAddress: true } },
  pet: { select: { onchainId: true, ownerId: true } },
  evidence: true,
  votes: true,
};

module.exports = function disputeRoutes(ctx) {
  const { db, config } = ctx;
  const router = express.Router();

  router.post('/disputes', authenticate({ required: true }), asyncHandler(async (req, res) => {
    const parsed = disputeBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(422, 'invalid_dispute', 'dispute payload invalid', parsed.error.flatten().fieldErrors);
    }
    const pet = await db.pet.findUnique({ where: { id: parsed.data.petId } });
    if (!pet) throw new AppError(404, 'not_found', 'pet not found');

    const dispute = await db.dispute.create({
      data: { petId: pet.id, claimantId: req.auth.userId, status: 'SUBMITTED' },
    });
    // ผูกหลักฐานที่ยื่นมากับคำร้อง (ต้องเป็นหลักฐานของสัตว์ตัวนี้)
    let linked = 0;
    for (const evId of parsed.data.evidenceIds || []) {
      const ev = await db.evidence.findUnique({ where: { id: evId } });
      if (!ev || ev.petId !== pet.id) {
        throw new AppError(422, 'invalid_evidence', `evidence ${evId} not found for this pet`);
      }
      await db.evidence.update({ where: { id: evId }, data: { disputeId: dispute.id } });
      linked += 1;
    }
    res.status(201).json({ dispute: { id: dispute.id, petId: dispute.petId, status: dispute.status }, linkedEvidence: linked, nextStep: 'รอ Reviewer คัดกรอง — คำร้องเองไม่ระงับทะเบียน' });
  }));

  router.get('/disputes/:id', authenticate({ required: true }), asyncHandler(async (req, res) => {
    const dispute = await db.dispute.findUnique({ where: { id: req.params.id }, include: DISPUTE_INCLUDE });
    if (!dispute) throw new AppError(404, 'not_found', 'dispute not found');
    const isClaimant = dispute.claimantId === req.auth.userId;
    const isHolder = dispute.pet.ownerId === req.auth.userId;
    const isPrivileged = PRIVILEGED.includes(req.auth.role);
    if (!isClaimant && !isHolder && !isPrivileged) {
      throw new AppError(403, 'forbidden', 'not a party of this dispute');
    }
    res.json(serializeDispute(dispute));
  }));

  router.post('/disputes/:id/evidence', authenticate({ required: true }), asyncHandler(async (req, res) => {
    const parsed = disputeEvidenceSchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(422, 'invalid_evidence', 'evidence payload invalid', parsed.error.flatten().fieldErrors);
    }
    const dispute = await db.dispute.findUnique({ where: { id: req.params.id } });
    if (!dispute) throw new AppError(404, 'not_found', 'dispute not found');
    const isClaimant = dispute.claimantId === req.auth.userId;
    if (!isClaimant && !PRIVILEGED.includes(req.auth.role)) {
      throw new AppError(403, 'forbidden', 'only the claimant or reviewers can attach evidence');
    }
    const bytes = assertEvidenceFile({ fileBase64: parsed.data.fileBase64, mimeType: parsed.data.mimeType });
    const nonce = randomNonce(16);
    const digest = evidenceDigestOf(nonce, sha256Hex(bytes));
    const storageKey = saveEvidence(config.storageDir, bytes, parsed.data.mimeType);
    const evidence = await db.evidence.create({
      data: {
        petId: dispute.petId,
        uploaderId: req.auth.userId,
        storageKey,
        digest,
        nonce,
        fileName: parsed.data.fileName || null,
        type: parsed.data.type,
        disputeId: dispute.id,
      },
    });
    res.status(201).json({ evidence: { id: evidence.id, digest: evidence.digest, type: evidence.type } });
  }));

  return router;
};

module.exports.serializeDispute = serializeDispute;
module.exports.DISPUTE_INCLUDE = DISPUTE_INCLUDE;
