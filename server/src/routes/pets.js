/**
 * Pets + Evidence routes (Project.md §5, §11)
 * - POST /pets            ลงทะเบียนข้อมูลฝั่ง server + profileDigest สำหรับยิง registerPet บน chain เอง
 * - GET /pets/me          ทะเบียนของผู้ใช้
 * - GET /pets/:id         owner หรือผู้รับรองเท่านั้น
 * - POST /pets/:id/evidence  อัปโหลดหลักฐาน (server เก็บไฟล์ + คำนวณ digest พร้อม nonce)
 * - GET /evidence/:id     authorized only — stream ไฟล์จริง
 * API success ≠ tx success — สถานะจริงตาม receipt บน chain
 */
const express = require('express');
const { z } = require('zod');
const { AppError, asyncHandler } = require('../lib/errors');
const { authenticate } = require('../lib/session');
const { assertChipNumber, chipTokenFor, encryptChip, decryptChip } = require('../lib/chip');
const { evidenceDigestOf, profileDigestOf, sha256Hex, randomNonce } = require('../lib/digest');
const { assertEvidenceFile, saveEvidence, readEvidence, mimeForType } = require('../lib/evidence-store');

const SEX = ['male', 'female', 'unknown'];
const EVIDENCE_TYPES = ['ADOPTION', 'PURCHASE', 'MEDICAL', 'CHIP_IMPLANT', 'OTHER'];

const petBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  species: z.string().trim().min(1).max(50),
  breed: z.string().trim().max(100).optional().default(''),
  sex: z.enum(SEX).default('unknown'),
  birthYearApprox: z.number().int().min(1980).max(2100).optional(),
  color: z.string().trim().max(100).optional().default(''),
  markings: z.string().trim().max(500).optional().default(''),
  microchipNumber: z.string().optional(),
});

const evidenceBodySchema = z.object({
  type: z.enum(EVIDENCE_TYPES),
  fileBase64: z.string(),
  mimeType: z.string(),
  fileName: z.string().trim().max(200).optional(),
});

const PRIVILEGED = ['VET', 'REVIEWER', 'COMMITTEE'];

function petProfileView(pet) {
  const profile = JSON.parse(pet.profileJson);
  return profile;
}

function serializePet(pet, { includeChip = false, config = null } = {}) {
  const out = {
    id: pet.id,
    onchainId: pet.onchainId !== null && pet.onchainId !== undefined ? pet.onchainId.toString() : null,
    profile: petProfileView(pet),
    profileVersion: pet.profileVersion,
    createdAt: pet.createdAt.toISOString(),
    chip: null,
    evidence: (pet.evidence || []).map((e) => ({ id: e.id, type: e.type, digest: e.digest, fileName: e.fileName, createdAt: e.createdAt.toISOString() })),
    verifications: (pet.verifications || []).map((v) => ({ id: v.id, type: v.type, decision: v.decision, txHash: v.txHash, createdAt: v.createdAt.toISOString() })),
    cards: (pet.cards || []).map((c) => ({ version: c.version, issuedAt: c.issuedAt.toISOString(), txHash: c.txHash })),
  };
  if (pet.microchips && pet.microchips.length) {
    const chip = pet.microchips[pet.microchips.length - 1];
    out.chip = {
      chipToken: chip.chipToken,
      status: chip.status,
    };
    // เลขชิปถอดรหัสให้เจ้าของเท่านั้น — vet เทียบผ่าน HMAC ฝั่ง server
    if (includeChip && config && config.chipHmacKey) {
      out.chip.number = decryptChip(config.chipHmacKey, chip.encryptedChip);
    }
  }
  return out;
}

module.exports = function petRoutes(ctx) {
  const { db, config } = ctx;
  const router = express.Router();

  router.post('/pets', authenticate({ required: true }), asyncHandler(async (req, res) => {
    const parsed = petBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(422, 'invalid_pet', 'pet payload invalid', parsed.error.flatten().fieldErrors);
    }
    const data = parsed.data;
    let chipNumber = null;
    if (data.microchipNumber !== undefined) chipNumber = assertChipNumber(data.microchipNumber);

    const nonce = randomNonce(8);
    const profile = {
      name: data.name,
      species: data.species,
      breed: data.breed,
      sex: data.sex,
      birthYearApprox: data.birthYearApprox ?? null,
      color: data.color,
      markings: data.markings,
      profileNonce: nonce,
    };
    const profileDigest = profileDigestOf(profile, nonce);

    const pet = await db.pet.create({
      data: {
        profileJson: JSON.stringify(profile),
        ownerId: req.auth.userId,
        microchips: chipNumber
          ? {
              create: {
                encryptedChip: encryptChip(config.chipHmacKey, chipNumber),
                chipToken: chipTokenFor(config.chipHmacKey, chipNumber),
                status: 'pending',
              },
            }
          : undefined,
      },
      include: { microchips: true, evidence: true, verifications: true, cards: true },
    });
    // API นี้เตรียมข้อมูลเท่านั้น — การ registerPet(profileDigest) บน chain ต้อง Owner ลงนามเอง
    res.status(201).json({ pet: serializePet(pet), profileDigest, nextStep: 'registerPet(profileDigest) on-chain by owner wallet' });
  }));

  router.get('/pets/me', authenticate({ required: true }), asyncHandler(async (req, res) => {
    const pets = await db.pet.findMany({
      where: { ownerId: req.auth.userId },
      include: { microchips: true, evidence: true, verifications: true, cards: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ items: pets.map((p) => serializePet(p, { includeChip: true, config })) });
  }));

  router.get('/pets/:id', authenticate({ required: true }), asyncHandler(async (req, res) => {
    const pet = await db.pet.findUnique({
      where: { id: req.params.id },
      include: { microchips: true, evidence: true, verifications: true, cards: true, owner: { select: { id: true, walletAddress: true } } },
    });
    if (!pet) throw new AppError(404, 'not_found', 'pet not found');
    const isOwner = pet.ownerId === req.auth.userId;
    const isPrivileged = PRIVILEGED.includes(req.auth.role);
    if (!isOwner && !isPrivileged) throw new AppError(403, 'forbidden', 'not your pet');
    const view = serializePet(pet, { includeChip: isOwner, config });
    view.owner = { id: pet.owner.id, walletAddress: isPrivileged || isOwner ? pet.owner.walletAddress : undefined };
    res.json(view);
  }));

  router.post('/pets/:id/evidence', authenticate({ required: true }), asyncHandler(async (req, res) => {
    const parsed = evidenceBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(422, 'invalid_evidence', 'evidence payload invalid', parsed.error.flatten().fieldErrors);
    }
    const pet = await db.pet.findUnique({ where: { id: req.params.id } });
    if (!pet) throw new AppError(404, 'not_found', 'pet not found');
    if (pet.ownerId !== req.auth.userId && !PRIVILEGED.includes(req.auth.role)) {
      throw new AppError(403, 'forbidden', 'not your pet');
    }
    const bytes = assertEvidenceFile({ fileBase64: parsed.data.fileBase64, mimeType: parsed.data.mimeType });
    const nonce = randomNonce(16);
    const digest = evidenceDigestOf(nonce, sha256Hex(bytes));
    const storageKey = saveEvidence(config.storageDir, bytes, parsed.data.mimeType);
    const evidence = await db.evidence.create({
      data: {
        petId: pet.id,
        uploaderId: req.auth.userId,
        storageKey,
        digest,
        nonce,
        fileName: parsed.data.fileName || null,
        type: parsed.data.type,
      },
    });
    res.status(201).json({ evidence: { id: evidence.id, type: evidence.type, digest: evidence.digest, fileName: evidence.fileName }, nextStep: 'digest ถูกรวมใน bundleDigest ตอน vet/review ยืนยันบน chain' });
  }));

  router.get('/evidence/:id', authenticate({ required: true }), asyncHandler(async (req, res) => {
    const evidence = await db.evidence.findUnique({ where: { id: req.params.id }, include: { pet: { select: { ownerId: true } } } });
    if (!evidence) throw new AppError(404, 'not_found', 'evidence not found');
    const isOwner = evidence.pet.ownerId === req.auth.userId;
    const isUploader = evidence.uploaderId === req.auth.userId; // ผู้อัปโหลด (เช่น claimant ของข้อพิพาท) อ่านไฟล์ตัวเองได้
    const isPrivileged = PRIVILEGED.includes(req.auth.role);
    if (!isOwner && !isUploader && !isPrivileged) throw new AppError(403, 'forbidden', 'not allowed to access this evidence');
    const bytes = readEvidence(config.storageDir, evidence.storageKey);
    res.setHeader('Content-Type', mimeForType(evidence.storageKey));
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // RFC 6266/5987: filename เป็น ASCII-safe fallback, ชื่อจริง (รวมไทย) อยู่ใน filename*
    const displayName = evidence.fileName || evidence.id;
    const asciiFallback = displayName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(displayName)}`
    );
    res.send(bytes);
  }));

  return router;
};
