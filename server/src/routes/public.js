/**
 * Public card endpoint (Project.md §7.2, §11, §13)
 * GET /public/cards/:petId/:version — ข้อมูลขั้นต่ำ ไม่มีข้อมูลส่วนตัว:
 * ไม่มี wallet เจ้าของ, ชื่อ-ที่อยู่ผู้ใช้, เลขชิป, หลักฐาน, ผลตรวจ
 * สถานะจริงของบัตรอ่านจาก contract (getCardStatus) โดย client — API ให้ข้อมูลประกอบบัตรเท่านั้น
 */
const express = require('express');
const { AppError, asyncHandler } = require('../lib/errors');

module.exports = function publicRoutes(ctx) {
  const { db } = ctx;
  const router = express.Router();

  router.get('/public/cards/:petId/:version', asyncHandler(async (req, res) => {
    const { petId, version } = req.params;
    if (!/^\d+$/.test(petId)) throw new AppError(400, 'invalid_pet_id', 'petId must be an on-chain uint256 (digits only)');
    if (!/^\d+$/.test(version)) throw new AppError(400, 'invalid_version', 'version must be digits');
    const pet = await db.pet.findFirst({ where: { onchainId: BigInt(petId) }, include: { cards: true } });
    if (!pet) throw new AppError(404, 'not_found', 'no registration for this pet id');
    const card = pet.cards.find((c) => c.version === Number(version));
    if (!card) throw new AppError(404, 'not_found', 'no card issued at this version');

    const profile = JSON.parse(pet.profileJson);
    res.set('Cache-Control', 'public, max-age=60');
    res.json({
      petId,
      version: Number(version),
      pet: {
        // ข้อมูลสัตว์ขั้นต่ำ — ไม่มีข้อมูลส่วนตัวของผู้ถือทะเบียน
        name: profile.name,
        species: profile.species,
        breed: profile.breed || '',
        sex: profile.sex || 'unknown',
        color: profile.color || '',
      },
      card: {
        issuedAt: card.issuedAt.toISOString(),
        txHash: card.txHash || null,
      },
      // สถานะ Valid/Suspended/Revoked อ่านจาก contract โดย client ไม่ใช่จาก API นี้
      verifyHint: 'read getCardStatus(petId) from the PetChain contract for the authoritative status',
    });
  }));

  return router;
};
