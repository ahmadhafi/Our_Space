#!/usr/bin/env node
/**
 * Safe VAPID Key Rotation Helper for cPanel
 * Usage: node server/scripts/generate-vapid.js
 * Copy the printed VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_EMAIL into cPanel → Setup Node.js App → Environment Variables,
 * then Restart the Node.js App. Users just tap "Re-sync Device" once on Profile.
 */
const webpush = require('web-push');

const keys = webpush.generateVAPIDKeys();
console.log('\n=== New VAPID Keypair Generated ===\n');
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_EMAIL=mailto:admin@ourverse.my.id');
console.log('\nPaste all 3 variables into cPanel → Setup Node.js App → Environment Variables, then Restart.');
console.log('Note: After rotating keys, open Profile → Re-sync Device once on each phone.\n');
