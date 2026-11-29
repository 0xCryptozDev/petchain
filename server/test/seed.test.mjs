import test from 'node:test';
import { execFile } from 'node:child_process';
import { assert } from './helper.mjs';
import path from 'node:path';

const seedScript = path.resolve(process.cwd(), 'prisma/seed.js');

function runSeed(env) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [seedScript],
      {
        env: {
          ...process.env,
          TEST_DATABASE_URL: 'file:' + process.cwd().replace(/\\/g, '/') + '/test.db',
          NODE_ENV: env.NODE_ENV,
          ...(env.SEED_MNEMONIC ? { SEED_MNEMONIC: env.SEED_MNEMONIC } : {}),
        },
      },
      (err, stdout, stderr) => resolve({ err, stdout, stderr })
    );
  });
}

test('seed: refuses public test mnemonic on non-development env (escalation guard)', async () => {
  const { err, stderr } = await runSeed({ NODE_ENV: 'test' });
  assert.ok(err, 'seed must exit non-zero');
  assert.match(stderr + '', /refusing to seed public test mnemonic/);
});

test('seed: allows public test mnemonic only in development (with warning)', async () => {
  const { err, stdout, stderr } = await runSeed({ NODE_ENV: 'development' });
  assert.equal(err, null, 'seed should succeed in development');
  assert.match(stderr + '', /PUBLIC test mnemonic/);
  assert.match(stdout + '', /seed done/);
});

test('seed: SEED_MNEMONIC per deployment works without public-mnemonic restriction', async () => {
  // mnemonic จำลอง 12 words ที่ถูกต้อง (ไม่ใช่ความลับ — generate เพื่อทดสอบ)
  const { err, stdout } = await runSeed({
    NODE_ENV: 'test',
    SEED_MNEMONIC: 'legal winner thank year wave sausage worth useful legal winner thank yellow',
  });
  assert.equal(err, null, 'custom SEED_MNEMONIC must be allowed on any env');
  assert.match(stdout + '', /seed done/);
});
