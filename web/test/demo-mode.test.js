import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEMO_QUERY_PARAM,
  DEMO_STORAGE_KEY,
  applyDemoQuery,
  applyDemoQueryForPath,
  enterDemo,
  exitDemo,
  isDemo,
  parseDemoQuery,
  subscribe,
} from '../src/features/shared/demo-mode.js';

// --- localStorage จำลอง (node --test ไม่มี localStorage จริง) — pattern เดียวกับ contract-config.test.js ---
class MockStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
}

beforeEach(() => {
  globalThis.localStorage = new MockStorage();
});

test('parseDemoQuery: 1 → true, 0 → false, ค่าอื่น/ว่าง/ไม่ส่ง → null', () => {
  assert.equal(parseDemoQuery('1'), true);
  assert.equal(parseDemoQuery('0'), false);
  assert.equal(parseDemoQuery(' 1 '), true);
  for (const value of ['', '   ', '2', 'true', 'yes', 'demo', null, undefined]) {
    assert.equal(parseDemoQuery(value), null, `ค่า ${String(value)} ต้องเป็น null`);
  }
});

test('isDemo ค่าเริ่มต้นเป็น false เมื่อยังไม่เคยเข้าโหมดสาธิต', () => {
  assert.equal(isDemo(), false);
});

test('enterDemo persist ใน localStorage และ isDemo ตามทันที', () => {
  enterDemo();
  assert.equal(isDemo(), true);
  assert.equal(globalThis.localStorage.getItem(DEMO_STORAGE_KEY), '1');
});

test('exitDemo ลบค่าออกจาก localStorage และกลับเป็นโหมดจริง', () => {
  enterDemo();
  exitDemo();
  assert.equal(isDemo(), false);
  assert.equal(globalThis.localStorage.getItem(DEMO_STORAGE_KEY), null);
});

test('?demo=1 ยังใช้ได้เหมือนเดิม (backward-compat): sync แล้วเข้าโหมดสาธิต', () => {
  assert.equal(applyDemoQuery('?demo=1'), true);
  assert.equal(isDemo(), true);
  // แบบที่ location.search ส่งเข้ามาจริงใน browser (? นำหน้า + มี param อื่นปน)
  globalThis.localStorage = new MockStorage();
  assert.equal(applyDemoQuery('?demo=1&pet=2'), true);
  assert.equal(isDemo(), true);
});

test('?demo=0 ออกจากโหมดสาธิตแม้ flag เดิมเปิดอยู่', () => {
  enterDemo();
  assert.equal(applyDemoQuery('?demo=0'), false);
  assert.equal(isDemo(), false);
});

test('ไม่มี query หรือ query อื่น → คงสถานะเดิม (applyDemoQuery คืน null)', () => {
  enterDemo();
  assert.equal(applyDemoQuery(''), null);
  assert.equal(applyDemoQuery('?foo=bar'), null);
  assert.equal(isDemo(), true);
  exitDemo();
  assert.equal(applyDemoQuery('?pet=2&v=1'), null);
  assert.equal(isDemo(), false);
});

test('applyDemoQuery ใช้ชื่อ param ตาม DEMO_QUERY_PARAM ไม่สน param อื่นที่ลงท้ายคล้ายกัน', () => {
  assert.equal(DEMO_QUERY_PARAM, 'demo');
  assert.equal(applyDemoQuery('?mydemo=1'), null);
  assert.equal(isDemo(), false);
});

test('subscribe: ได้ยินทุกครั้งที่ enter/exit และหยุดเมื่อ unsubscribe', () => {
  let calls = 0;
  const unsubscribe = subscribe(() => {
    calls += 1;
  });
  enterDemo();
  exitDemo();
  assert.equal(calls, 2);
  unsubscribe();
  enterDemo();
  exitDemo();
  assert.equal(calls, 2);
});

test('subscribe: listener ตัวที่พังไม่กระทบตัวอื่น', () => {
  let calls = 0;
  const broken = subscribe(() => {
    throw new Error('พังโดยตั้งใจ');
  });
  const working = subscribe(() => {
    calls += 1;
  });
  enterDemo();
  assert.equal(calls, 1);
  broken();
  working();
});

test('applyDemoQueryForPath: /admin มี demo ของตัวเอง — ไม่ sync เป็น flag กลาง (cryptoz-review ข้อ 2)', () => {
  assert.equal(applyDemoQueryForPath('/admin', '?demo=1'), null);
  assert.equal(isDemo(), false);
  // path ลูกของ admin ก็ต้องข้ามเหมือนกัน
  assert.equal(applyDemoQueryForPath('/admin/reports', '?demo=1'), null);
  assert.equal(isDemo(), false);
});

test('applyDemoQueryForPath: path อื่น sync ตามปกติ (ยกเว้นเฉพาะ /admin)', () => {
  assert.equal(applyDemoQueryForPath('/', '?demo=1'), true);
  assert.equal(isDemo(), true);
  exitDemo();
  assert.equal(applyDemoQueryForPath('/verify', '?demo=0'), false);
  assert.equal(isDemo(), false);
  exitDemo();
  // เอกสารพฤติกรรม: ใช้ startsWith('/admin') จึงครอบ path ลูกและ /administrator ด้วย —
  // ไม่ใช่ route จริงของแอป (มีแค่ /admin) ข้ามได้ ปลอดภัยกว่าพลาด sync ในพื้นที่ admin
  assert.equal(applyDemoQueryForPath('/administrator', '?demo=1'), null);
  assert.equal(isDemo(), false);
});

test('Node guard: ไม่มี localStorage/window ก็ไม่ throw (เข้า-ออก-query ได้ครบ)', () => {
  delete globalThis.localStorage;
  assert.equal(isDemo(), false);
  assert.doesNotThrow(() => enterDemo());
  assert.doesNotThrow(() => exitDemo());
  assert.doesNotThrow(() => applyDemoQuery('?demo=1'));
  assert.doesNotThrow(() => applyDemoQuery('?demo=0'));
  assert.doesNotThrow(() => applyDemoQueryForPath('/admin', '?demo=1'));
  assert.equal(isDemo(), false);
});
