import { after, before, beforeEach, describe, it } from 'node:test';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let env;
const projectId = 'demo-moryongo-monitor-rules';
const auth = (uid, verified = true) => env.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: verified }).firestore();
const session = (uid = 'owner') => ({ uid, sessionId: 'sess_123', latitude: 13.45, longitude: 121.84, updatedAt: serverTimestamp() });
const ref = (db, uid = 'owner') => doc(db, 'liveMonitorSessions', uid);

before(async () => {
  env = await initializeTestEnvironment({ projectId, firestore: { rules: await readFile('firestore.rules', 'utf8') } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'admins', 'monitor'), { uid: 'monitor', grantedAt: new Date() });
  });
});

describe('monitor-only Firestore access', () => {
  it('allows a verified owner to create, update, read and delete their own fix', async () => {
    const owner = auth('owner');
    await assertSucceeds(setDoc(ref(owner), session()));
    await assertSucceeds(getDoc(ref(owner)));
    await assertSucceeds(updateDoc(ref(owner), { latitude: 13.46, updatedAt: serverTimestamp() }));
    await assertSucceeds(deleteDoc(ref(owner)));
  });

  it('allows verified allowlisted monitors to read and list, not change locations', async () => {
    await assertSucceeds(setDoc(ref(auth('owner')), session()));
    const monitor = auth('monitor');
    await assertSucceeds(getDoc(ref(monitor)));
    await assertSucceeds(getDocs(collection(monitor, 'liveMonitorSessions')));
    await assertFails(updateDoc(ref(monitor), { latitude: 13.5, updatedAt: serverTimestamp() }));
    await assertFails(deleteDoc(ref(monitor)));
  });

  it('denies anonymous, unverified, and non-admin readers, including queries', async () => {
    await assertSucceeds(setDoc(ref(auth('owner')), session()));
    for (const db of [env.unauthenticatedContext().firestore(), auth('other'), auth('monitor', false), auth('owner', false)]) {
      await assertFails(getDoc(ref(db)));
      await assertFails(getDocs(collection(db, 'liveMonitorSessions')));
    }
    await assertFails(getDocs(collection(auth('owner'), 'liveMonitorSessions')));
  });

  it('denies cross-user writes, spoofed owner IDs, forged timestamps and invalid fields', async () => {
    const other = auth('other');
    const owner = auth('owner');
    await assertFails(setDoc(ref(other), session()));
    await assertFails(setDoc(ref(owner), session('other')));
    await assertFails(setDoc(ref(auth('owner', false)), session()));
    await assertFails(setDoc(ref(owner), { ...session(), latitude: 999 }));
    await assertFails(setDoc(ref(owner), { ...session(), sessionId: '../other' }));
    await assertFails(setDoc(ref(owner), { ...session(), updatedAt: new Date(0) }));
    await assertFails(setDoc(ref(owner), { ...session(), extra: true }));
  });

  it('prevents non-admin users from granting themselves monitor access', async () => {
    const other = auth('other');
    await assertFails(setDoc(doc(other, 'admins', 'other'), { uid: 'other', grantedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(ref(auth('owner')), session()));
    await assertFails(getDoc(ref(other)));
  });

  it('removes monitor access immediately after allowlist revocation', async () => {
    await assertSucceeds(setDoc(ref(auth('owner')), session()));
    const monitor = auth('monitor');
    await assertSucceeds(getDoc(ref(monitor)));
    await env.withSecurityRulesDisabled(async (context) => deleteDoc(doc(context.firestore(), 'admins', 'monitor')));
    await assertFails(getDoc(ref(monitor)));
  });
});
