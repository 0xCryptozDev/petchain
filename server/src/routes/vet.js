/**
 * Vet routes (Project.md §7.1, §11; docs/vet-admin-integration.md "Queue contract")
 * GET  /vet/requests            → {items: [PetReview]} — คิวตรวจสัตว์ + ประวัติที่รับรองแล้ว
 * POST /vet/requests/:id/review → {chipToken, evidenceDigest} สำหรับยิง verifyAnimal บน chain เอง
 * role ต้องเป็น VET (จาก DB)
 */
const express = require('express');
const { z } = require('zod');
const { AppError, asyncHandler } = require('../lib/errors');
const { authenticate } = require('../lib/session');
const { assertChipNumber, chipTokenFor, encryptChip, chipMatches } = require('../lib/chip');
const { bundleDigestOf } = require('../lib/digest');

const reviewBodySchema = z
  .object({
    inspected: z.boolean(),
    chipRead: z.boolean(),
    microchipNumber: z.string().optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((d) => !(d.chipRead && d.microchipNumber === undefined), {
    message: 'chipRead=true requires microchipNumber read from the animal',
    path: ['microchipNumber'],
  });

const PET_INCLUDE = {
  owner: { select: { walletAddress: true } },
  microchips: true,
  evidence: true,
  verifications: true,
  cards: true,
};

function latestVerification(pet, type) {
  const rows = (pet.verifications || []).filter((v) => v.type === type).sort((a, b) => b.createdAt - a.createdAt);
  return rows[0] || null;
}

/** PetReview item สำหรับ queue ของ vet/admin (docs/vet-admin-integration.md) */
function toPetReview(pet) {
  const profile = JSON.parse(pet.profileJson);
  const animal = latestVerification(pet, 'ANIMAL');
  const ownership = latestVerification(pet, 'OWNERSHIP');
  return {
    id: pet.id,
    onchainId: pet.onchainId !== null && pet.onchainId !== undefined ? pet.onchainId.toString() : null,
    name: profile.name,
    species: profile.species,
    breed: profile.breed || '',
    chip: (pet.microchips || []).length > 0,
    animalVerified: Boolean(animal && animal.decision === 'APPROVED'),
    ownershipVerified: Boolean(ownership && ownership.decision === 'APPROVED'),
    suspended: Boolean(latestVerification(pet, 'SUSPENSION') && latestVerification(pet, 'SUSPENSION').decision === 'SUSPENDED'),
    holder: pet.owner.walletAddress,
    evidence: (pet.evidence || []).map((e) => ({ id: e.id, type: e.type, digest: e.digest, fileName: e.fileName })),
    cards: (pet.cards || []).map((c) => ({ version: c.version, issuedAt: c.issuedAt.toISOString(), txHash: c.txHash })),
  };
}

async function computeBundleDigest(db, petId, stableNonce) {
  const evidence = await db.evidence.findMany({ where: { petId }, select: { id: true, digest: true } });
  return bundleDigestOf(evidence, stableNonce);
}

module.exports = function vetRoutes(ctx) {
  const { db, config } = ctx;
  const router = express.Router();

  router.get('/vet/requests', authenticate({ required: true, roles: ['VET'] }), asyncHandler(async (req, res) => {
    const pets = await db.pet.findMany({ include: PET_INCLUDE, orderBy: { createdAt: 'desc' } });
    res.json({ items: pets.map(toPetReview) });
  }));

  router.post('/vet/requests/:id/review', authenticate({ required: true, roles: ['VET'] }), asyncHandler(async (req, res) => {
    const parsed = reviewBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(422, 'invalid_review', 'review payload invalid', parsed.error.flatten().fieldErrors);
    }
    const data = parsed.data;
    if (!data.inspected || !data.chipRead) {
      throw new AppError(422, 'inspection_incomplete', 'inspected and chipRead must both be true to certify');
    }
    const pet = await db.pet.findUnique({ where: { id: req.params.id }, include: PET_INCLUDE });
    if (!pet) throw new AppError(404, 'not_found', 'pet not found');
    if (latestVerification(pet, 'ANIMAL') && latestVerification(pet, 'ANIMAL').decision === 'APPROVED') {
      throw new AppError(409, 'already_verified', 'animal already certified for this pet');
    }

    let chip = pet.microchips && pet.microchips.length ? pet.microchips[pet.microchips.length - 1] : null;
    const chipNumber = assertChipNumber(data.microchipNumber);
    if (chip) {
      // มีชิปผูกไว้แล้ว (จาก owner) — เลขที่ vet อ่านต้องตรงกัน (เทียบผ่าน HMAC)
      if (!chipMatches(config.chipHmacKey, chipNumber, chip)) {
        throw new AppError(409, 'chip_mismatch', 'read chip does not match the chip registered for this pet');
      }
    } else {
      // ยังไม่มี — สร้างใหม่ (unique chipToken กันชิปซ้ำทั้งระบบ)
      const chipToken = chipTokenFor(config.chipHmacKey, chipNumber);
      const dup = await db.microchip.findUnique({ where: { chipToken } });
      if (dup && dup.petId !== pet.id) {
        throw new AppError(409, 'chip_token_conflict', 'this microchip is already bound to another registration');
      }
      chip = await db.microchip.create({
        data: {
          petId: pet.id,
          encryptedChip: encryptChip(config.chipHmacKey, chipNumber),
          chipToken,
          status: 'pending',
        },
      });
    }

    const verification = await db.verification.create({
      data: { petId: pet.id, verifierId: req.auth.userId, type: 'ANIMAL', decision: 'APPROVED', notes: data.notes || null },
    });
    const evidenceDigest = await computeBundleDigest(db, pet.id, verification.id);
    await db.microchip.update({ where: { id: chip.id }, data: { status: 'verified' } });

    res.json({
      chipToken: chip.chipToken,
      evidenceDigest,
      verificationId: verification.id,
      nextStep: 'verifyAnimal(petId, chipToken, evidenceDigest) on-chain by vet wallet',
    });
  }));

  return router;
};

module.exports.toPetReview = toPetReview;
module.exports.computeBundleDigest = computeBundleDigest;
module.exports.latestVerification = latestVerification;
