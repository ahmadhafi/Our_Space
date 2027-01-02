const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

// Set environment variables before requiring the app
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_for_our_space_app_1234567890';
process.env.PGUSER = process.env.PGUSER || 'postgres';
process.env.PGPASSWORD = process.env.PGPASSWORD || 'postgres';
process.env.PGHOST = process.env.PGHOST || 'localhost';
process.env.PGDATABASE = process.env.PGDATABASE || 'ourspace';
process.env.PGPORT = process.env.PGPORT || '5432';

const app = require('../index');
const { getDb, ensureInitialized } = require('../db/connection');
const { uploadsDir } = require('../services/storage');

let server;
let baseUrl;
let cookies = {};

function updateCookies(resHeaders) {
  const setCookie = resHeaders.getSetCookie ? resHeaders.getSetCookie() : (resHeaders['set-cookie'] || []);
  for (const cookieStr of setCookie) {
    const [pair] = cookieStr.split(';');
    const [key, val] = pair.split('=');
    if (key) {
      if (val) cookies[key.trim()] = val.trim();
      else delete cookies[key.trim()];
    }
  }
}

function getCookieHeader() {
  return Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function request(method, urlPath, { body, headers = {}, isFormData = false } = {}) {
  const reqHeaders = {
    ...headers
  };
  const cookieHeader = getCookieHeader();
  if (cookieHeader) {
    reqHeaders['Cookie'] = cookieHeader;
  }

  let reqBody = body;
  if (body && !isFormData && typeof body === 'object' && !(body instanceof Buffer)) {
    reqHeaders['Content-Type'] = 'application/json';
    reqBody = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: reqHeaders,
    body: reqBody
  });

  updateCookies(res.headers);

  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return { status: res.status, data, headers: res.headers };
}

// 1x1 transparent PNG buffer for upload tests
const SAMPLE_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const SAMPLE_PNG_BUFFER = Buffer.from(SAMPLE_PNG_BASE64, 'base64');

test('Our Space Full Application Test Suite', async (t) => {
  t.before(async () => {
    await ensureInitialized();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  t.after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    const db = getDb();
    await db.end();
  });

  await t.test('1. Health Check & Static Assets', async () => {
    const res = await request('GET', '/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');

    const notFound = await request('GET', '/api/nonexistent-endpoint');
    assert.equal(notFound.status, 404);
  });

  await t.test('2. Authentication (Login, Me, Refresh, Invalid Login)', async () => {
    // Invalid login
    const badLogin = await request('POST', '/api/auth/login', {
      body: { username: 'hafi', password: 'wrongpassword' }
    });
    assert.equal(badLogin.status, 401);

    // Valid login as hafi
    const loginRes = await request('POST', '/api/auth/login', {
      body: { username: 'hafi', password: 'sayanglila' }
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.username, 'hafi');
    assert.ok(cookies.access_token, 'access_token cookie should be set');
    assert.ok(cookies.refresh_token, 'refresh_token cookie should be set');

    // Get current user (/api/auth/me)
    const meRes = await request('GET', '/api/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.username, 'hafi');

    // Refresh token rotation
    const refreshRes = await request('POST', '/api/auth/refresh');
    assert.equal(refreshRes.status, 200);
    assert.equal(refreshRes.data.user.username, 'hafi');
  });

  await t.test('3. Profile & Avatar Upload (Multipart, HEIC/PNG/JPEG, Base64 fallback, Theme, Password)', async () => {
    // Get all profiles
    const allRes = await request('GET', '/api/profile');
    assert.equal(allRes.status, 200);
    assert.ok(Array.isArray(allRes.data.users));
    assert.ok(allRes.data.users.length >= 2);

    // Get specific profile
    const profRes = await request('GET', '/api/profile/hafi');
    assert.equal(profRes.status, 200);
    assert.equal(profRes.data.profile.username, 'hafi');
    assert.equal(profRes.data.profile.is_owner, true);

    // Update profile fields (display_name, bio, link, split_ratio_percent)
    const updateTextRes = await request('PUT', '/api/profile', {
      body: {
        display_name: 'Hafi Updated',
        bio: 'Testing bio update',
        link: 'https://ourverse.my.id',
        split_ratio_percent: 60
      }
    });
    assert.equal(updateTextRes.status, 200);
    assert.equal(updateTextRes.data.profile.display_name, 'Hafi Updated');
    assert.equal(updateTextRes.data.profile.bio, 'Testing bio update');
    assert.equal(updateTextRes.data.profile.split_ratio_percent, 60);

    // Update profile picture via Multipart FormData (standard JPEG/PNG)
    const formData1 = new FormData();
    formData1.append('avatar', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'avatar1.png');
    const avatarRes1 = await request('PUT', '/api/profile', {
      body: formData1,
      isFormData: true
    });
    assert.equal(avatarRes1.status, 200, `Avatar multipart upload failed: ${JSON.stringify(avatarRes1.data)}`);
    assert.ok(avatarRes1.data.profile.avatar, 'Profile should have avatar path');
    assert.ok(avatarRes1.data.profile.avatar.startsWith('avatars/'), `Expected avatars/... got ${avatarRes1.data.profile.avatar}`);

    // Verify uploaded avatar file is accessible via /uploads/<avatarPath>
    const serveAvatar1 = await request('GET', `/uploads/${avatarRes1.data.profile.avatar}`);
    assert.equal(serveAvatar1.status, 200, 'Uploaded avatar should be served by /uploads');

    // Update profile picture via Multipart FormData with mobile HEIC MIME type (compressed to JPEG in browser)
    const formDataHeic = new FormData();
    formDataHeic.append('avatar', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/heic' }), 'iphone_photo.jpg');
    const avatarResHeic = await request('PUT', '/api/profile', {
      body: formDataHeic,
      isFormData: true
    });
    assert.equal(avatarResHeic.status, 200, `HEIC avatar upload failed: ${JSON.stringify(avatarResHeic.data)}`);
    assert.ok(avatarResHeic.data.profile.avatar.startsWith('avatars/'));

    // Update profile picture via Base64 fallback
    const avatarResBase64 = await request('PUT', '/api/profile', {
      body: {
        avatar_base64: `data:image/png;base64,${SAMPLE_PNG_BASE64}`
      }
    });
    assert.equal(avatarResBase64.status, 200, `Base64 avatar upload failed: ${JSON.stringify(avatarResBase64.data)}`);
    assert.ok(avatarResBase64.data.profile.avatar.startsWith('avatars/'));

    // Clean up test avatar file & reset profile fields
    const { deleteMedia } = require('../services/storage');
    await deleteMedia(avatarResBase64.data.profile.avatar);
    await getDb().query("UPDATE users SET avatar = NULL, display_name = 'Hafi', bio = '', link = '', split_ratio_percent = 50 WHERE username = 'hafi'");

    // Update Theme (including 'cute' and 'sakura')
    for (const preset of ['sakura', 'lavender', 'mint', 'twilight', 'cute', 'custom']) {
      const themeRes = await request('PUT', '/api/profile/theme', {
        body: {
          theme_preset: preset,
          accent_color: '#f9a8d4',
          bg_color: '#fff0f5'
        }
      });
      assert.equal(themeRes.status, 200, `Theme preset ${preset} failed: ${JSON.stringify(themeRes.data)}`);
      assert.equal(themeRes.data.theme.theme_preset, preset);
    }

    //Change Password & change back
    const pwRes1 = await request('PUT', '/api/auth/password', {
      body: { currentPassword: 'sayanglila', newPassword: 'newpassword123' }
    });
    assert.equal(pwRes1.status, 200);

    const pwRes2 = await request('PUT', '/api/profile/password', {
      body: { currentPassword: 'newpassword123', newPassword: 'sayanglila' }
    });
    assert.equal(pwRes2.status, 200);

    // Update user email & test Forgot Password + 6-digit Reset Code + Partner Recovery
    const emailRes = await request('PUT', '/api/profile', {
      body: { email: 'hafi@ourverse.my.id' }
    });
    assert.equal(emailRes.status, 200);
    assert.equal(emailRes.data.profile.email, 'hafi@ourverse.my.id');

    // Request forgot-password OTP code
    const forgotRes = await request('POST', '/api/auth/forgot-password', {
      body: { identifier: 'hafi' }
    });
    assert.equal(forgotRes.status, 200, `Forgot password failed: ${JSON.stringify(forgotRes.data)}`);

    // Verify generated OTP is stored hashed (64-char SHA-256 hex, NOT plaintext 6 digits)
    const { rows: resetRows } = await getDb().query(
      'SELECT code FROM password_resets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
      [emailRes.data.profile.id]
    );
    assert.equal(resetRows.length, 1);
    const storedOtpHash = resetRows[0].code;
    assert.match(storedOtpHash, /^[a-f0-9]{64}$/, 'OTP must be stored as 64-char SHA-256 hash');

    // Wrong OTP must fail with 400
    const badResetRes = await request('POST', '/api/auth/reset-password', {
      body: { identifier: 'hafi@ourverse.my.id', code: '000000', newPassword: 'recoveredpassword' }
    });
    assert.equal(badResetRes.status, 400);

    // Seed a known hashed OTP for end-to-end verification
    const crypto = require('crypto');
    const knownOtp = '654321';
    const knownOtpHash = crypto.createHash('sha256').update(`${emailRes.data.profile.id}:${knownOtp}`).digest('hex');
    await getDb().query(
      'UPDATE password_resets SET code = $1 WHERE user_id = $2',
      [knownOtpHash, emailRes.data.profile.id]
    );

    // Reset password using 6-digit code
    const resetPwRes = await request('POST', '/api/auth/reset-password', {
      body: {
        identifier: 'hafi@ourverse.my.id',
        code: knownOtp,
        newPassword: 'recoveredpassword'
      }
    });
    assert.equal(resetPwRes.status, 200);

    // Login using email & new recovered password
    const loginByEmailRes = await request('POST', '/api/auth/login', {
      body: { username: 'hafi@ourverse.my.id', password: 'recoveredpassword' }
    });
    assert.equal(loginByEmailRes.status, 200);
    assert.equal(loginByEmailRes.data.user.username, 'hafi');

    // Restore original password 'sayanglila'
    const restorePwRes = await request('PUT', '/api/auth/password', {
      body: { currentPassword: 'recoveredpassword', newPassword: 'sayanglila' }
    });
    assert.equal(restorePwRes.status, 200);

    // Partner Recovery test (set email for lila)
    const partnerRecRes = await request('PUT', '/api/auth/partner-recovery', {
      body: {
        partnerUsername: 'lila',
        email: 'lila@ourverse.my.id'
      }
    });
    assert.equal(partnerRecRes.status, 200);

    // Clean up test emails
    await getDb().query("UPDATE users SET email = NULL WHERE username IN ('hafi', 'lila')");
  });

  await t.test('4. Posts Feed (Create text/media post, Get posts, Like/Unlike, Comment, Delete)', async () => {
    // Create post with text and image
    const postForm = new FormData();
    postForm.append('text', 'Hello from automated test! ❤️');
    postForm.append('media', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'post_image.png');

    const createRes = await request('POST', '/api/posts', {
      body: postForm,
      isFormData: true
    });
    assert.equal(createRes.status, 201, `Create post failed: ${JSON.stringify(createRes.data)}`);
    const post = createRes.data.post;
    assert.equal(post.text, 'Hello from automated test! ❤️');
    assert.equal(post.media.length, 1);

    // Get posts feed
    const feedRes = await request('GET', '/api/posts?page=1');
    assert.equal(feedRes.status, 200);
    assert.ok(feedRes.data.posts.some(p => p.id === post.id));

    // Toggle Like ON
    const likeRes1 = await request('POST', `/api/posts/${post.id}/like`);
    assert.equal(likeRes1.status, 200);
    assert.equal(likeRes1.data.liked, true);
    assert.equal(likeRes1.data.like_count, 1);

    // Toggle Like OFF
    const likeRes2 = await request('POST', `/api/posts/${post.id}/like`);
    assert.equal(likeRes2.status, 200);
    assert.equal(likeRes2.data.liked, false);
    assert.equal(likeRes2.data.like_count, 0);

    // Add comment
    const commentRes = await request('POST', `/api/posts/${post.id}/comments`, {
      body: { text: 'Sweet post!' }
    });
    assert.equal(commentRes.status, 201);
    const commentId = commentRes.data.comment.id;

    // Get comments
    const getCommentsRes = await request('GET', `/api/posts/${post.id}/comments`);
    assert.equal(getCommentsRes.status, 200);
    assert.equal(getCommentsRes.data.comments.length, 1);

    // Delete comment
    const delCommentRes = await request('DELETE', `/api/posts/${post.id}/comments/${commentId}`);
    assert.equal(delCommentRes.status, 200);

    // Delete post
    const delPostRes = await request('DELETE', `/api/posts/${post.id}`);
    assert.equal(delPostRes.status, 200);
  });

  await t.test('5. Stories (Create text & media story, Fetch active stories, Delete story)', async () => {
    // Create text story
    const textStoryForm = new FormData();
    textStoryForm.append('media_type', 'text');
    textStoryForm.append('text_content', 'Feeling happy!');
    textStoryForm.append('bg_color', '#FF3366');

    const createTextStory = await request('POST', '/api/stories', {
      body: textStoryForm,
      isFormData: true
    });
    assert.equal(createTextStory.status, 201, `Create text story failed: ${JSON.stringify(createTextStory.data)}`);

    // Create image story
    const imgStoryForm = new FormData();
    imgStoryForm.append('media_type', 'image');
    imgStoryForm.append('text_content', 'Photo story caption');
    imgStoryForm.append('media', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'story.png');

    const createImgStory = await request('POST', '/api/stories', {
      body: imgStoryForm,
      isFormData: true
    });
    assert.equal(createImgStory.status, 201, `Create image story failed: ${JSON.stringify(createImgStory.data)}`);

    // Fetch stories
    const getStories = await request('GET', '/api/stories');
    assert.equal(getStories.status, 200);
    assert.ok(getStories.data.users.length >= 1);

    // Delete stories
    const delStory1 = await request('DELETE', `/api/stories/${createTextStory.data.story.id}`);
    assert.equal(delStory1.status, 200);

    const delStory2 = await request('DELETE', `/api/stories/${createImgStory.data.story.id}`);
    assert.equal(delStory2.status, 200);
  });

  await t.test('6. Chat (List chats, Send text & media message, Read receipts, Fetch history)', async () => {
    const listRes = await request('GET', '/api/chat');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.chats.length >= 1);
    const partner = listRes.data.chats[0];

    // Send text message
    const msgRes = await request('POST', `/api/chat/${partner.id}`, {
      body: { text: 'Hi sayang!' }
    });
    assert.equal(msgRes.status, 201);
    assert.equal(msgRes.data.message.text, 'Hi sayang!');

    // Send image message
    const mediaForm = new FormData();
    mediaForm.append('media_type', 'image');
    mediaForm.append('media', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'chat.png');
    const mediaMsgRes = await request('POST', `/api/chat/${partner.id}`, {
      body: mediaForm,
      isFormData: true
    });
    assert.equal(mediaMsgRes.status, 201);
    assert.ok(mediaMsgRes.data.message.file_path.startsWith('chat/'));

    // Get chat history
    const historyRes = await request('GET', `/api/chat/${partner.id}`);
    assert.equal(historyRes.status, 200);
    assert.ok(historyRes.data.messages.length >= 2);

    // Mark messages as read
    const readRes = await request('PUT', `/api/chat/${partner.id}/read`);
    assert.equal(readRes.status, 200);

    // Clean up test chat media file
    const { deleteMedia } = require('../services/storage');
    await deleteMedia(mediaMsgRes.data.message.file_path);
  });

  await t.test('7. Finance (Entries CRUD, Zero-Based Budgets, Goals & Contributions, Trends)', async () => {
    const month = '2026-11';

    // 1. Add shared income entry so we can set budgets
    const incomeRes = await request('POST', '/api/finance', {
      body: {
        amount: 10000000,
        type: 'income',
        category: 'Salary',
        note: 'Monthly Salary',
        date: `${month}-01`,
        split_type: 'shared'
      }
    });
    assert.equal(incomeRes.status, 201, `Create income failed: ${JSON.stringify(incomeRes.data)}`);
    const incomeId = incomeRes.data.entry.id;

    // 2. Add shared expense entry
    const expenseRes = await request('POST', '/api/finance', {
      body: {
        amount: 250000,
        type: 'expense',
        category: 'Food',
        note: 'Dinner together',
        date: `${month}-02`,
        split_type: 'shared'
      }
    });
    assert.equal(expenseRes.status, 201);
    const expenseId = expenseRes.data.entry.id;

    // 3. Edit expense entry
    const editExpenseRes = await request('PUT', `/api/finance/${expenseId}`, {
      body: {
        amount: 300000,
        type: 'expense',
        category: 'Food',
        note: 'Dinner & Dessert',
        date: `${month}-02`
      }
    });
    assert.equal(editExpenseRes.status, 200);
    assert.equal(editExpenseRes.data.entry.amount, 300000);

    // 4. Set category budget bounded by income
    const budgetRes = await request('POST', '/api/finance/budget', {
      body: {
        month,
        amount: 2000000,
        category: 'Food',
        type: 'shared'
      }
    });
    assert.equal(budgetRes.status, 200, `Set budget failed: ${JSON.stringify(budgetRes.data)}`);

    // 5. Fetch finance summary & ZBB
    const getFinRes = await request('GET', `/api/finance?month=${month}&view=shared`);
    assert.equal(getFinRes.status, 200);
    assert.ok(getFinRes.data.summary.totalIncome >= 10000000);
    assert.ok(getFinRes.data.summary.totalExpense >= 300000);
    assert.ok(getFinRes.data.zeroBasedBudget);

    // 6. Create Savings Goal
    const goalRes = await request('POST', '/api/finance/goals', {
      body: {
        title: 'Holiday Trip',
        target_amount: 5000000,
        deadline: '2026-12-31',
        type: 'shared'
      }
    });
    assert.equal(goalRes.status, 201, `Create goal failed: ${JSON.stringify(goalRes.data)}`);
    const goalId = goalRes.data.id;

    // 7. Edit Savings Goal (verifies updated_at column works!)
    const editGoalRes = await request('PUT', `/api/finance/goals/${goalId}`, {
      body: {
        title: 'Bali Holiday Trip',
        target_amount: 6000000
      }
    });
    assert.equal(editGoalRes.status, 200, `Edit goal failed: ${JSON.stringify(editGoalRes.data)}`);
    assert.equal(editGoalRes.data.title, 'Bali Holiday Trip');

    // 8. Contribute to Goal
    const contribRes = await request('PUT', `/api/finance/goals/${goalId}/contribute`, {
      body: { amount: 1000000, instrument: 'Bank Transfer' }
    });
    assert.equal(contribRes.status, 200);
    assert.equal(contribRes.data.new_amount, 1000000);

    // 9. Get Goals with contribution history
    const getGoalsRes = await request('GET', '/api/finance/goals?view=shared');
    assert.equal(getGoalsRes.status, 200);
    const createdGoal = getGoalsRes.data.goals.find(g => g.id === goalId);
    assert.ok(createdGoal);
    assert.equal(createdGoal.history.length, 1);
    const contribId = createdGoal.history[0].id;

    // 10. Edit & Delete Contribution
    const editContribRes = await request('PUT', `/api/finance/goals/contributions/${contribId}`, {
      body: { amount: 1500000, instrument: 'Gold' }
    });
    assert.equal(editContribRes.status, 200);

    const delContribRes = await request('DELETE', `/api/finance/goals/contributions/${contribId}`);
    assert.equal(delContribRes.status, 200);

    // 11. Delete Goal
    const delGoalRes = await request('DELETE', `/api/finance/goals/${goalId}`);
    assert.equal(delGoalRes.status, 200);

    // 12. Get Trends
    const trendsRes = await request('GET', '/api/finance/trends?view=shared');
    assert.equal(trendsRes.status, 200);
    assert.ok(Array.isArray(trendsRes.data.trends));

    // 13. Clean up budget and entries
    const budgetToDel = getFinRes.data.budgetList.find(b => b.category === 'Food');
    if (budgetToDel) {
      const delBudgetRes = await request('DELETE', `/api/finance/budget/${budgetToDel.id}`);
      assert.equal(delBudgetRes.status, 200);
    }
    const delExpRes = await request('DELETE', `/api/finance/${expenseId}`);
    assert.equal(delExpRes.status, 200);
    const delIncRes = await request('DELETE', `/api/finance/${incomeId}`);
    assert.equal(delIncRes.status, 200);
  });

  await t.test('8. Activity Logs & Filtering', async () => {
    const actRes = await request('GET', '/api/activity?page=1');
    assert.equal(actRes.status, 200);
    assert.ok(Array.isArray(actRes.data.logs));
    assert.ok(actRes.data.logs.length > 0);

    // Filter by action_type including newly added FINANCE_ENTRY_EDITED and STORY_CREATED
    for (const actionType of ['PROFILE_UPDATED', 'FINANCE_ENTRY_EDITED', 'STORY_CREATED']) {
      const filterRes = await request('GET', `/api/activity?action_type=${actionType}`);
      assert.equal(filterRes.status, 200, `Filtering by ${actionType} failed`);
    }
  });

  await t.test('9. Push Notifications (VAPID Key, Subscribe, Status, Unsubscribe)', async () => {
    const vapidRes = await request('GET', '/api/push/vapid-public-key');
    assert.equal(vapidRes.status, 200);
    assert.ok(vapidRes.data.publicKey);

    const dummyEndpoint = 'https://fcm.googleapis.com/fcm/send/test-device-endpoint-123';
    const subRes = await request('POST', '/api/push/subscribe', {
      body: {
        endpoint: dummyEndpoint,
        keys: { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' }
      }
    });
    assert.equal(subRes.status, 201);

    const statusRes = await request('GET', `/api/push/status?endpoint=${encodeURIComponent(dummyEndpoint)}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.isCurrentDeviceRegistered, true);

    const unsubRes = await request('POST', '/api/push/unsubscribe', {
      body: { endpoint: dummyEndpoint }
    });
    assert.equal(unsubRes.status, 200);
  });

  await t.test('10. Wedding Hub (Settings, Savings Pace, Starter Checklist, Vendors & Payments, Guests Estimator)', async () => {
    await getDb().query('DELETE FROM wedding_tasks');
    await getDb().query('DELETE FROM wedding_transactions');
    await getDb().query('DELETE FROM wedding_vendors');
    await getDb().query('DELETE FROM wedding_guests');
    await getDb().query('UPDATE wedding_settings SET lamaran_budget = 0');
    // 1. Create a shared finance goal to link to Wedding Fund
    const goalRes = await request('POST', '/api/finance/goals', {
      body: { title: 'Wedding Fund Test', target_amount: 100000000, type: 'shared' }
    });
    assert.equal(goalRes.status, 201);
    const goalId = goalRes.data.id;

    await request('PUT', `/api/finance/goals/${goalId}/contribute`, {
      body: { amount: 25000000, instrument: 'Savings' }
    });

    // 2. Update wedding settings linked to goal
    const setRes = await request('PUT', '/api/wedding/settings', {
      body: {
        title: 'Hafi & Lila Wedding',
        wedding_date: '2027-12-22',
        target_budget: 100000000,
        linked_goal_id: goalId,
        catering_cost_per_pax: 100000
      }
    });
    assert.equal(setRes.status, 200);
    assert.equal(setRes.data.settings.title, 'Hafi & Lila Wedding');

    // 3. Seed starter Indonesian wedding checklist
    const seedRes = await request('POST', '/api/wedding/tasks/seed-defaults');
    assert.equal(seedRes.status, 201);
    assert.equal(seedRes.data.count, 15);
    const firstTaskId = seedRes.data.tasks[0].id;

    // 4. Toggle task completed
    const toggleRes = await request('PATCH', `/api/wedding/tasks/${firstTaskId}/toggle`);
    assert.equal(toggleRes.status, 200);
    assert.equal(toggleRes.data.task.is_completed, true);

    // 5. Add vendor & record DP payment
    const vendorRes = await request('POST', '/api/wedding/vendors', {
      body: {
        name: 'Grand Ballroom',
        category: 'Venue',
        status: 'booked',
        total_price: 40000000,
        paid_amount: 0,
        due_date: '2027-06-01'
      }
    });
    assert.equal(vendorRes.status, 201);
    const vendorId = vendorRes.data.vendor.id;

    const payRes = await request('POST', `/api/wedding/vendors/${vendorId}/pay`, {
      body: { amount: 10000000 }
    });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.data.vendor.paid_amount, 10000000);
    assert.equal(payRes.data.vendor.status, 'dp_paid');

    // 6. Add guests & verify catering cost estimate
    const guestRes = await request('POST', '/api/wedding/guests', {
      body: { name: 'Budi & Family', side: 'mutual', pax: 4, invitation_status: 'confirmed' }
    });
    assert.equal(guestRes.status, 201);
    const guestId = guestRes.data.guest.id;

    // 7. Verify overview analytics
    const ovRes = await request('GET', '/api/wedding/overview');
    assert.equal(ovRes.status, 200);
    assert.equal(ovRes.data.savings.saved, 25000000);
    assert.equal(ovRes.data.savings.progressPct, 25);
    assert.ok(ovRes.data.savings.monthlyRequired > 0);
    assert.equal(ovRes.data.savings.perPersonMonthly.length, 2);
    assert.equal(ovRes.data.tasksSummary.completed, 1);
    assert.equal(ovRes.data.vendorsSummary.paid, 10000000);
    assert.equal(ovRes.data.guestsSummary.totalPax, 4);
    assert.equal(ovRes.data.guestsSummary.estimatedCateringCost, 400000);
    assert.ok(ovRes.data.readinessPct > 0);

    // 8. Activity log filter for wedding actions
    const actRes = await request('GET', '/api/activity?action_type=WEDDING_TASK_COMPLETED');
    assert.equal(actRes.status, 200);

    // 9. Clean up test records
    await request('DELETE', `/api/wedding/guests/${guestId}`);
    await request('DELETE', `/api/wedding/vendors/${vendorId}`);
    await getDb().query('DELETE FROM wedding_tasks');
    await getDb().query('UPDATE wedding_settings SET wedding_date = NULL, target_budget = 0, linked_goal_id = NULL, catering_cost_per_pax = 0');
    await request('DELETE', `/api/finance/goals/${goalId}`);
  });

  await t.test('11. Advanced Upgrades (Chat Reply/React/Pin/Unsend/Search, Finance Personal Trends/Recurring/Settle, Wedding Sync & Notes, Post Edit & Bookmark)', async () => {
    // --- A. Posts: Edit Caption & Bookmark / Saved Memories ---
    const postCreate = await request('POST', '/api/posts', {
      body: { text: 'Initial memory caption' }
    });
    assert.equal(postCreate.status, 201);
    const postId = postCreate.data.post.id;

    const editPostRes = await request('PUT', `/api/posts/${postId}`, {
      body: { text: 'Updated memory caption' }
    });
    assert.equal(editPostRes.status, 200);
    assert.equal(editPostRes.data.post.text, 'Updated memory caption');

    const bmOn = await request('POST', `/api/posts/${postId}/bookmark`, { body: {} });
    assert.equal(bmOn.status, 200);
    assert.equal(bmOn.data.bookmarked, true);

    const savedFeed = await request('GET', '/api/posts?bookmarked=true');
    assert.equal(savedFeed.status, 200);
    assert.ok(savedFeed.data.posts.some(p => p.id === postId && p.user_bookmarked === true));

    const bmOff = await request('POST', `/api/posts/${postId}/bookmark`, { body: {} });
    assert.equal(bmOff.status, 200);
    assert.equal(bmOff.data.bookmarked, false);

    await request('DELETE', `/api/posts/${postId}`);

    // --- B. Chat: Typing, Reply, React, Pin, Search, Unsend ---
    const chatListRes = await request('GET', '/api/chat');
    assert.equal(chatListRes.status, 200);
    const partnerId = chatListRes.data.chats[0].id;

    const typingRes = await request('POST', `/api/chat/${partnerId}/typing`, { body: {} });
    assert.equal(typingRes.status, 200);

    const msg1Res = await request('POST', `/api/chat/${partnerId}`, {
      body: { text: 'UniqueSearchKeyword123 Hello!' }
    });
    assert.equal(msg1Res.status, 201);
    const msg1Id = msg1Res.data.message.id;

    const msg2Res = await request('POST', `/api/chat/${partnerId}`, {
      body: { text: 'Replying to you!', reply_to_message_id: msg1Id }
    });
    assert.equal(msg2Res.status, 201);
    const msg2Id = msg2Res.data.message.id;

    const reactRes = await request('PATCH', `/api/chat/messages/${msg1Id}/react`, {
      body: { emoji: '❤️' }
    });
    assert.equal(reactRes.status, 200);
    assert.ok(Array.isArray(reactRes.data.reactions['❤️']));
    assert.equal(reactRes.data.reactions['❤️'].length, 1);

    const pinRes = await request('PATCH', `/api/chat/messages/${msg1Id}/pin`, { body: {} });
    assert.equal(pinRes.status, 200);
    assert.equal(pinRes.data.is_pinned, true);

    const searchChatRes = await request('GET', `/api/chat/${partnerId}?q=UniqueSearchKeyword123`);
    assert.equal(searchChatRes.status, 200);
    assert.ok(searchChatRes.data.messages.some(m => m.id === msg1Id));
    assert.ok(searchChatRes.data.pinned.some(p => p.id === msg1Id));

    const unsendRes = await request('DELETE', `/api/chat/messages/${msg2Id}`);
    assert.equal(unsendRes.status, 200);
    assert.equal(unsendRes.data.deleted, true);

    // Clean up test chat messages
    await getDb().query('DELETE FROM messages WHERE id IN ($1, $2)', [msg1Id, msg2Id]);

    // --- C. Finance: Personal Trends (B1 fix), Recurring Bills, Settlement ---
    const personalTrendsRes = await request('GET', '/api/finance/trends?view=personal');
    assert.equal(personalTrendsRes.status, 200);
    assert.ok(Array.isArray(personalTrendsRes.data.trends));

    const recCreateRes = await request('POST', '/api/finance/recurring', {
      body: { title: 'Test WiFi', amount: 350000, category: 'Internet Bill', due_day: 10, split_type: 'shared' }
    });
    assert.equal(recCreateRes.status, 201);
    const recId = recCreateRes.data.item.id;

    const recRecordRes = await request('POST', `/api/finance/recurring/${recId}/record`, {
      body: { month: '2026-12' }
    });
    assert.equal(recRecordRes.status, 201);
    assert.ok(recRecordRes.data.entry.id);

    const settleRes = await request('POST', '/api/finance/settle', {
      body: { amount: 175000, debtorName: 'Hafi', creditorName: 'Lila', month: '2026-12' }
    });
    assert.equal(settleRes.status, 200);

    await request('DELETE', `/api/finance/${recRecordRes.data.entry.id}`);
    await request('DELETE', `/api/finance/recurring/${recId}`);

    // --- D. Wedding: Vendor Sync to Finance & Pre-Marriage Notes ---
    const syncVendorRes = await request('POST', '/api/wedding/vendors', {
      body: { name: 'Sync Test Catering', category: 'Catering', status: 'booked', total_price: 20000000 }
    });
    assert.equal(syncVendorRes.status, 201);
    const syncVendorId = syncVendorRes.data.vendor.id;

    const syncPayRes = await request('POST', `/api/wedding/vendors/${syncVendorId}/pay`, {
      body: { amount: 5000000, sync_to_finance: true }
    });
    assert.equal(syncPayRes.status, 200);
    assert.ok(syncPayRes.data.syncedFinanceEntry?.id);

    // Clean up synced finance entry & vendor
    await request('DELETE', `/api/finance/${syncPayRes.data.syncedFinanceEntry.id}`);
    await request('DELETE', `/api/wedding/vendors/${syncVendorId}`);

    // Pre-Marriage Notes
    const seedNotesRes = await request('POST', '/api/wedding/notes/seed-defaults', { body: {} });
    assert.equal(seedNotesRes.status, 201);
    assert.equal(seedNotesRes.data.count, 5);

    const customNoteRes = await request('POST', '/api/wedding/notes', {
      body: { topic: 'Honeymoon Plan', category: 'Future', content: 'Bali or Japan' }
    });
    assert.equal(customNoteRes.status, 201);
    const noteId = customNoteRes.data.note.id;

    const updNoteRes = await request('PUT', `/api/wedding/notes/${noteId}`, {
      body: { content: 'Japan in spring!' }
    });
    assert.equal(updNoteRes.status, 200);
    assert.equal(updNoteRes.data.note.content, 'Japan in spring!');

    await request('DELETE', `/api/wedding/notes/${noteId}`);
    await getDb().query('DELETE FROM wedding_notes');
  });

  await t.test('12. Smart Investment Vault (Bibit/Bareksa CRUD, Wedding Fund Auto-Sync & Hybrid AI Coach)', async () => {
    // 1. Add Bibit mutual fund pocket allocated to Wedding Fund
    const invCreateRes = await request('POST', '/api/investments', {
      body: {
        platform: 'Bibit',
        name: 'Dana Nikah RDPU',
        asset_type: 'mutual_fund',
        invested_amount: 15000000,
        current_value: 16200000,
        include_in_wedding: true
      }
    });
    assert.equal(invCreateRes.status, 201, `Create investment failed: ${JSON.stringify(invCreateRes.data)}`);
    const invId = invCreateRes.data.investment.id;

    // 2. Verify GET /api/investments summary
    const invListRes = await request('GET', '/api/investments');
    assert.equal(invListRes.status, 200);
    assert.ok(invListRes.data.summary.totalValue >= 16200000);
    assert.ok(invListRes.data.summary.weddingAllocatedValue >= 16200000);

    // 3. Update balance
    const invUpdRes = await request('PUT', `/api/investments/${invId}`, {
      body: { current_value: 17000000 }
    });
    assert.equal(invUpdRes.status, 200);
    assert.equal(Number(invUpdRes.data.investment.current_value), 17000000);

    // 4. Verify Wedding Overview auto-includes wedding-allocated investment
    const wedOvRes = await request('GET', '/api/wedding/overview');
    assert.equal(wedOvRes.status, 200);
    assert.ok(wedOvRes.data.savings.investmentSaved >= 17000000);
    assert.ok(wedOvRes.data.savings.saved >= 17000000);

    // 5. Verify Hybrid AI Financial Coach endpoint
    const aiRes = await request('GET', '/api/investments/ai-insights');
    assert.equal(aiRes.status, 200);
    assert.ok(typeof aiRes.data.score === 'number' && aiRes.data.score >= 15 && aiRes.data.score <= 100);
    assert.ok(typeof aiRes.data.headline === 'string' && aiRes.data.headline.length > 0);
    assert.ok(Array.isArray(aiRes.data.tips) && aiRes.data.tips.length > 0);
    assert.ok(aiRes.data.metrics.totalInvestmentValue >= 17000000);

    // 5b. Verify Interactive AI Coach Chat & Gemini Pro Context Export endpoints
    const aiChatRes = await request('POST', '/api/investments/ai-chat', {
      body: {
        message: 'Berapa total dana investasi nikah kita saat ini?',
        history: [{ role: 'model', text: 'Halo!' }]
      }
    });
    assert.equal(aiChatRes.status, 200, `AI chat failed: ${JSON.stringify(aiChatRes.data)}`);
    assert.ok(typeof aiChatRes.data.reply === 'string' && aiChatRes.data.reply.length > 0);

    const aiCtxRes = await request('GET', '/api/investments/ai-context');
    assert.equal(aiCtxRes.status, 200);
    assert.ok(typeof aiCtxRes.data.prompt === 'string' && aiCtxRes.data.prompt.includes('LIVE COUPLE DATA'));

    // 6. Clean up test investment
    const delInvRes = await request('DELETE', `/api/investments/${invId}`);
    assert.equal(delInvRes.status, 200);
  });

  await t.test('13. Lamaran Journey, Separate Wedding Finance Ledger & Seserahan Tracker', async () => {
    await getDb().query('DELETE FROM wedding_transactions');
    await getDb().query('DELETE FROM wedding_seserahan');
    await getDb().query('DELETE FROM wedding_tasks');

    // 1. Update Lamaran date & separate Lamaran budget
    const setRes = await request('PUT', '/api/wedding/settings', {
      body: {
        engagement_date: '2027-06-15',
        lamaran_budget: 25000000,
        target_budget: 120000000
      }
    });
    assert.equal(setRes.status, 200);
    assert.equal(Number(setRes.data.settings.lamaran_budget), 25000000);

    // 2. Seed 8 starter Lamaran tasks
    const seedLamRes = await request('POST', '/api/wedding/tasks/seed-lamaran', { body: {} });
    assert.equal(seedLamRes.status, 201);
    assert.equal(seedLamRes.data.count, 8);

    // 3. Record separate Wedding Income & Lamaran Expense (must NOT pollute daily finance)
    const wedIncRes = await request('POST', '/api/wedding/finance', {
      body: { type: 'income', event_phase: 'lamaran', category: 'Setoran Hafi', amount: 10000000, note: 'Tabungan Lamaran' }
    });
    assert.equal(wedIncRes.status, 201);
    const wedIncId = wedIncRes.data.transaction.id;

    const wedExpRes = await request('POST', '/api/wedding/finance', {
      body: { type: 'expense', event_phase: 'lamaran', category: 'Cincin', amount: 4000000, note: 'Cincin Lamaran' }
    });
    assert.equal(wedExpRes.status, 201);
    const wedExpId = wedExpRes.data.transaction.id;

    // 4. Verify Wedding Finance percentage analytics
    const finRes = await request('GET', '/api/wedding/finance');
    assert.equal(finRes.status, 200);
    assert.equal(finRes.data.summary.totalIncome, 10000000);
    assert.equal(finRes.data.summary.totalExpense, 4000000);
    assert.equal(finRes.data.summary.lamaranSpent, 4000000);
    assert.equal(finRes.data.summary.expensePctOfIncome, 40);
    assert.equal(finRes.data.summary.savedPctOfIncome, 60);
    assert.ok(finRes.data.summary.contributionByUser.length > 0);
    assert.ok(finRes.data.summary.expenseByCategory.length > 0);

    // 5. Seed & update Seserahan tracker
    const seedSesRes = await request('POST', '/api/wedding/seserahan/seed-defaults', { body: {} });
    assert.equal(seedSesRes.status, 201);
    assert.equal(seedSesRes.data.count, 6);
    const firstSesId = seedSesRes.data.items[0].id;

    const updSesRes = await request('PUT', `/api/wedding/seserahan/${firstSesId}`, {
      body: { status: 'wrapped', actual_price: 800000 }
    });
    assert.equal(updSesRes.status, 200);
    assert.equal(updSesRes.data.item.status, 'wrapped');

    // 5b. Meeting Minutes (MoM), AI Summarizer, Pin, 1-Tap Action -> Checklist Sync & Attachments
    const sumRes = await request('POST', '/api/wedding/notes/summarize', {
      body: { rawText: 'Meeting keluarga\nSepakat tanggal lamaran 15 Juni 2027\nPerlu hubungi vendor catering minggu ini' }
    });
    assert.equal(sumRes.status, 200);
    assert.ok(sumRes.data.topic && sumRes.data.decisions);

    const momRes = await request('POST', '/api/wedding/notes', {
      body: {
        topic: 'Meeting Keluarga Lamaran',
        note_type: 'meeting',
        event_phase: 'lamaran',
        category: 'Family',
        meeting_date: '2026-12-25',
        location: 'Rumah Lila',
        attendees: 'Hafi, Lila, Orang Tua',
        decisions: 'Lamaran disepakati 15 Juni 2027',
        content: 'Bahas konsep acara lamaran dan konsumsi.',
        action_items: [{ id: 'act-1', text: 'Hubungi catering lamaran', assigned_to: 'Hafi', done: false }]
      }
    });
    assert.equal(momRes.status, 201, `Create MoM failed: ${JSON.stringify(momRes.data)}`);
    const momId = momRes.data.note.id;

    const pinMomRes = await request('PATCH', `/api/wedding/notes/${momId}/pin`, { body: {} });
    assert.equal(pinMomRes.status, 200);
    assert.equal(pinMomRes.data.note.is_pinned, true);

    const syncActRes = await request('POST', `/api/wedding/notes/${momId}/sync-action`, {
      body: { action_id: 'act-1' }
    });
    assert.equal(syncActRes.status, 201, `Sync action failed: ${JSON.stringify(syncActRes.data)}`);
    assert.ok(syncActRes.data.task?.id);

    const attForm = new FormData();
    attForm.append('file', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'venue-plan.png');
    const attRes = await request('POST', `/api/wedding/notes/${momId}/attachments`, {
      body: attForm,
      isFormData: true
    });
    assert.equal(attRes.status, 201, `Attachment upload failed: ${JSON.stringify(attRes.data)}`);
    assert.ok(attRes.data.attachment?.url?.startsWith('wedding/'));

    await request('DELETE', `/api/wedding/notes/${momId}`);

    // 6. Clean up test records
    await request('DELETE', `/api/wedding/finance/${wedIncId}`);
    await request('DELETE', `/api/wedding/finance/${wedExpId}`);
    await getDb().query('DELETE FROM wedding_transactions');
    await getDb().query('DELETE FROM wedding_seserahan');
    await getDb().query('DELETE FROM wedding_tasks');
    await getDb().query('DELETE FROM wedding_notes');
    await getDb().query('UPDATE wedding_settings SET engagement_date = NULL, lamaran_budget = 0, target_budget = 0');
  });

  await t.test('14. Security Hardening, Excel (.xlsx) Export/Template, Weekly Report & Fail-Safe Backup/Restore', async () => {
    // 1. Verify private /uploads blocks unauthenticated requests (401)
    const unauthUploadRes = await fetch(`${baseUrl}/uploads/avatars/nonexistent.png`);
    assert.equal(unauthUploadRes.status, 401, 'Unauthenticated /uploads request must return 401');

    // 2. Verify unsafe HTML file upload to wedding attachments is rejected (400)
    const tmpNoteRes = await request('POST', '/api/wedding/notes', {
      body: { topic: 'Security Filter Test', content: 'Testing upload filter' }
    });
    assert.equal(tmpNoteRes.status, 201);
    const tmpNoteId = tmpNoteRes.data.note.id;

    const badForm = new FormData();
    badForm.append('file', new Blob(['<script>alert(1)</script>'], { type: 'text/html' }), 'evil.html');
    const badUploadRes = await request('POST', `/api/wedding/notes/${tmpNoteId}/attachments`, {
      body: badForm,
      isFormData: true
    });
    assert.equal(badUploadRes.status, 400, 'Unsafe HTML upload must be rejected with 400');

    await request('DELETE', `/api/wedding/notes/${tmpNoteId}`);

    // 3. Verify Weekly Progress & Finance Report endpoint
    const weeklyRes = await request('GET', '/api/reports/weekly');
    assert.equal(weeklyRes.status, 200, `Weekly report failed: ${JSON.stringify(weeklyRes.data)}`);
    assert.ok(weeklyRes.data.report.dailyFinance);
    assert.ok(weeklyRes.data.report.weddingFinance);
    assert.ok(weeklyRes.data.report.investments);
    assert.ok(weeklyRes.data.report.progress);

    // 4. Verify Live Excel (.xlsx) and Blank Template (.xlsx) return valid ZIP/OOXML buffers
    const cookieHeader = getCookieHeader();

    const excelLiveRes = await fetch(`${baseUrl}/api/reports/export/excel`, { headers: { Cookie: cookieHeader } });
    assert.equal(excelLiveRes.status, 200);
    const liveBuf = Buffer.from(await excelLiveRes.arrayBuffer());
    assert.equal(liveBuf.subarray(0, 4).toString('hex'), '504b0304', 'Live Excel must start with valid ZIP/XLSX magic bytes');
    assert.ok(liveBuf.length > 1500, 'Live Excel workbook should contain full sheets');

    const excelTplRes = await fetch(`${baseUrl}/api/reports/export/template`, { headers: { Cookie: cookieHeader } });
    assert.equal(excelTplRes.status, 200);
    const tplBuf = Buffer.from(await excelTplRes.arrayBuffer());
    assert.equal(tplBuf.subarray(0, 4).toString('hex'), '504b0304', 'Excel template must start with valid ZIP/XLSX magic bytes');
    assert.ok(tplBuf.length > 1500, 'Excel template should contain formatted guide & data sheets');

    // 5. Verify Fail-Safe Backup Creation, Status, Download, Checksum & Safe Transactional Restore
    const createBakRes = await request('POST', '/api/reports/backup/create', { body: {} });
    assert.equal(createBakRes.status, 201, `Create backup failed: ${JSON.stringify(createBakRes.data)}`);
    assert.ok(createBakRes.data.backup.filename.startsWith('ourspace-backup-'));

    const statusRes = await request('GET', '/api/reports/backup/status');
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.security.strictCors, true);
    assert.equal(statusRes.data.security.privateAuthenticatedUploads, true);
    assert.ok(statusRes.data.backups.length >= 1);

    const dlBakRes = await request('GET', '/api/reports/backup/download');
    assert.equal(dlBakRes.status, 200);
    assert.ok(dlBakRes.data.checksum && dlBakRes.data.tables);

    // Tampered checksum must be rejected
    const badRestoreRes = await request('POST', '/api/reports/backup/restore', {
      body: { snapshot: { ...dlBakRes.data, checksum: 'tampered_checksum_value' } }
    });
    assert.equal(badRestoreRes.status, 400, 'Corrupted backup checksum must be rejected');

    // Valid snapshot restores cleanly inside a transaction + creates pre-restore safety backup
    const restoreRes = await request('POST', '/api/reports/backup/restore', {
      body: { snapshot: dlBakRes.data }
    });
    assert.equal(restoreRes.status, 200, `Safe restore failed: ${JSON.stringify(restoreRes.data)}`);
    assert.ok(restoreRes.data.safetyBackup.includes('pre-restore'));

    // 6. Verify Weekly Email Digest (simulated cleanly in test mode when user has email)
    await getDb().query("UPDATE users SET email = 'hafi@ourverse.my.id' WHERE username = 'hafi'");
    const emailDigestRes = await request('POST', '/api/reports/weekly/send-email', { body: {} });
    assert.equal(emailDigestRes.status, 200, `Weekly email digest failed: ${JSON.stringify(emailDigestRes.data)}`);
    assert.ok(emailDigestRes.data.sentCount >= 1);
    await getDb().query("UPDATE users SET email = NULL WHERE username = 'hafi'");

    // Clean up test disk backups created during test run
    const fs = require('fs');
    const path = require('path');
    const { backupsDir } = require('../services/backupService');
    if (fs.existsSync(backupsDir)) {
      for (const f of fs.readdirSync(backupsDir)) {
        if (f.startsWith('ourspace-backup-') || f === '.scheduler-state.json') {
          fs.unlinkSync(path.join(backupsDir, f));
        }
      }
    }
  });

  await t.test('15. Revisions: Story Seen Rings, Budget Breakdown Auto-Sync, Language Preference & Lamaran/Wedding Seserahan Planner', async () => {
    await getDb().query('DELETE FROM wedding_budget_items');
    await getDb().query('DELETE FROM wedding_seserahan');
    await getDb().query('DELETE FROM wedding_seserahan_sections');

    // 1. Story seen state: create story -> unseen -> mark viewed -> all_viewed becomes true
    const textStoryRes = await request('POST', '/api/stories', {
      body: { media_type: 'text', text_content: 'Seen ring test!', bg_color: '#ec4899' }
    });
    assert.equal(textStoryRes.status, 201);
    const storyId = textStoryRes.data.story.id;

    const beforeView = await request('GET', '/api/stories');
    assert.equal(beforeView.status, 200);
    const myGroupBefore = beforeView.data.users.find((u) => u.stories.some((s) => s.id === storyId));
    assert.ok(myGroupBefore, 'Story group should exist');
    const storyBefore = myGroupBefore.stories.find((s) => s.id === storyId);
    assert.equal(storyBefore.viewed, false, 'New story should start unseen');
    assert.equal(myGroupBefore.all_viewed, false, 'Group ring should be active while unseen');

    const markViewRes = await request('POST', `/api/stories/${storyId}/view`, { body: {} });
    assert.equal(markViewRes.status, 200);
    assert.equal(markViewRes.data.viewed, true);

    const afterView = await request('GET', '/api/stories');
    const myGroupAfter = afterView.data.users.find((u) => u.stories.some((s) => s.id === storyId));
    const storyAfter = myGroupAfter.stories.find((s) => s.id === storyId);
    assert.equal(storyAfter.viewed, true, 'Story should be marked viewed after POST /view');
    assert.equal(myGroupAfter.all_viewed, true, 'Group ring should turn off once all stories are viewed');

    await request('DELETE', `/api/stories/${storyId}`);

    // 2. Budget Customization & Breakdown Auto-Sync
    const addLamItem1 = await request('POST', '/api/wedding/budget-items', {
      body: { event_phase: 'lamaran', category: 'Dekorasi', item_name: 'Backdrop Lamaran', planned_amount: 3500000, notes: 'Vendor A' }
    });
    assert.equal(addLamItem1.status, 201);

    const addLamItem2 = await request('POST', '/api/wedding/budget-items', {
      body: { event_phase: 'lamaran', category: 'Catering', item_name: 'Konsumsi Keluarga', planned_amount: 6500000 }
    });
    assert.equal(addLamItem2.status, 201);

    // Enable auto-sync breakdown mode for Lamaran -> lamaran_budget should become 10,000,000
    const modeRes = await request('PUT', '/api/wedding/settings', {
      body: { lamaran_budget_mode: 'breakdown' }
    });
    assert.equal(modeRes.status, 200);
    assert.equal(Number(modeRes.data.settings.lamaran_budget), 10000000);

    // Update one breakdown item -> lamaran_budget auto-updates to 12,000,000
    const updItemRes = await request('PUT', `/api/wedding/budget-items/${addLamItem1.data.item.id}`, {
      body: { planned_amount: 5500000 }
    });
    assert.equal(updItemRes.status, 200);

    const budgetListRes = await request('GET', '/api/wedding/budget-items');
    assert.equal(budgetListRes.status, 200);
    assert.equal(budgetListRes.data.totals.lamaran, 12000000);
    assert.equal(budgetListRes.data.budgets.lamaran, 12000000);
    assert.equal(budgetListRes.data.modes.lamaran, 'breakdown');

    // 3. Language preference (ID / EN)
    const setIdRes = await request('PUT', '/api/profile/language', { body: { language: 'id' } });
    assert.equal(setIdRes.status, 200);
    assert.equal(setIdRes.data.language, 'id');

    const meIdRes = await request('GET', '/api/auth/me');
    assert.equal(meIdRes.status, 200);
    assert.equal(meIdRes.data.user.language, 'id');

    const setEnRes = await request('PUT', '/api/profile/language', { body: { language: 'en' } });
    assert.equal(setEnRes.status, 200);
    assert.equal(setEnRes.data.language, 'en');

    // 4. Seserahan Revamp: Custom sections, separate Lamaran & Wedding, remarks, tracker & e-commerce link
    const secLamRes = await request('POST', '/api/wedding/seserahan/sections', {
      body: { event_phase: 'lamaran', name: 'Skincare & Makeup' }
    });
    assert.equal(secLamRes.status, 201);

    const secWedRes = await request('POST', '/api/wedding/seserahan/sections', {
      body: { event_phase: 'wedding', name: 'Mahar & Emas' }
    });
    assert.equal(secWedRes.status, 201);

    // Unsafe javascript: link must be rejected
    const badLinkRes = await request('POST', '/api/wedding/seserahan', {
      body: { event_phase: 'lamaran', section: 'Skincare & Makeup', item_name: 'Bad Link', link: 'javascript:alert(1)' }
    });
    assert.equal(badLinkRes.status, 400);

    const lamItemRes = await request('POST', '/api/wedding/seserahan', {
      body: {
        event_phase: 'lamaran',
        recipient: 'bride',
        section: 'Skincare & Makeup',
        item_name: 'Serum & Sunscreen Bundle',
        brand: 'Skintific',
        quantity: 2,
        estimated_price: 1200000,
        actual_price: 1100000,
        status: 'bought',
        purchase_type: 'online',
        link: 'https://shopee.co.id/product/12345',
        notes: 'Beli pas tanggal kembar'
      }
    });
    assert.equal(lamItemRes.status, 201);
    assert.equal(lamItemRes.data.item.link, 'https://shopee.co.id/product/12345');
    assert.equal(lamItemRes.data.item.brand, 'Skintific');

    const wedItemRes = await request('POST', '/api/wedding/seserahan', {
      body: {
        event_phase: 'wedding',
        recipient: 'groom',
        section: 'Mahar & Emas',
        item_name: 'Logam Mulia 10gr',
        brand: 'Antam',
        quantity: 1,
        estimated_price: 15000000,
        actual_price: 0,
        status: 'ordered',
        purchase_type: 'offline',
        notes: 'Cek harga Antam minggu depan'
      }
    });
    assert.equal(wedItemRes.status, 201);
    assert.equal(wedItemRes.data.item.status, 'ordered');
    assert.equal(wedItemRes.data.item.purchase_type, 'offline');

    const sesGetRes = await request('GET', '/api/wedding/seserahan');
    assert.equal(sesGetRes.status, 200);
    assert.equal(sesGetRes.data.summary.lamaran.totalPlanned, 1200000);
    assert.equal(sesGetRes.data.summary.lamaran.variance, 100000);
    assert.equal(sesGetRes.data.summary.lamaran.checkedItems, 1);
    assert.equal(sesGetRes.data.summary.wedding.orderedItems, 1);
    assert.equal(sesGetRes.data.summary.wedding.totalPlanned, 15000000);
    assert.equal(sesGetRes.data.summary.wedding.remainingNeeded, 15000000);
    assert.equal(sesGetRes.data.summary.overall.totalPlanned, 16200000);

    // Seed complete Pria template for Lamaran (curated 5 categories)
    const seedTplRes = await request('POST', '/api/wedding/seserahan/seed-template', {
      body: { event_phase: 'lamaran', recipient: 'groom' }
    });
    assert.equal(seedTplRes.status, 201);
    assert.ok(seedTplRes.data.count >= 15, 'Groom template should seed full categorized items');

    // Cleanup test rows
    await getDb().query('DELETE FROM wedding_budget_items');
    await getDb().query('DELETE FROM wedding_seserahan');
    await getDb().query('DELETE FROM wedding_seserahan_sections');
    await getDb().query("UPDATE wedding_settings SET lamaran_budget = 0, lamaran_budget_mode = 'manual', wedding_budget_mode = 'manual'");
  });

  await t.test('16. Wedding Super-App Upgrades (Seserahan Expense Sync & Photo, Moodboard, Rundown, Vendor Comparison & Due-Date Reminders)', async () => {
    await getDb().query('DELETE FROM wedding_moodboard');
    await getDb().query('DELETE FROM wedding_rundown');

    // 1. Seserahan 1-tap Sync Expense & Product Photo Upload
    const sesCreate = await request('POST', '/api/wedding/seserahan', {
      body: {
        event_phase: 'lamaran',
        recipient: 'bride',
        section: 'Makeup',
        item_name: 'Cushion & Lip Tint',
        brand: 'Wardah',
        estimated_price: 450000,
        actual_price: 0,
        status: 'planned'
      }
    });
    assert.equal(sesCreate.status, 201);
    const sesId = sesCreate.data.item.id;

    // 1-tap Sync to Wedding Ledger (should default actual_price to estimated_price and mark bought)
    const syncRes1 = await request('POST', `/api/wedding/seserahan/${sesId}/sync-expense`, { body: {} });
    assert.equal(syncRes1.status, 201, `Sync expense failed: ${JSON.stringify(syncRes1.data)}`);
    assert.ok(!syncRes1.data.alreadySynced);
    assert.ok(syncRes1.data.transaction?.id);
    assert.equal(Number(syncRes1.data.transaction.amount), 450000);
    assert.equal(syncRes1.data.item.synced_tx_id, syncRes1.data.transaction.id);
    assert.equal(syncRes1.data.item.status, 'bought');

    // Second sync call must be idempotent (no duplicate ledger entry)
    const syncRes2 = await request('POST', `/api/wedding/seserahan/${sesId}/sync-expense`, { body: {} });
    assert.equal(syncRes2.status, 200);
    assert.equal(syncRes2.data.alreadySynced, true);

    // Product photo upload & removal
    const photoForm = new FormData();
    photoForm.append('file', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'product.png');
    const photoUpRes = await request('POST', `/api/wedding/seserahan/${sesId}/photo`, {
      body: photoForm,
      isFormData: true
    });
    assert.equal(photoUpRes.status, 201, `Photo upload failed: ${JSON.stringify(photoUpRes.data)}`);
    assert.ok(photoUpRes.data.item.photo_url);

    const photoDelRes = await request('DELETE', `/api/wedding/seserahan/${sesId}/photo`);
    assert.equal(photoDelRes.status, 200);
    assert.equal(photoDelRes.data.item.photo_url, '');

    // 2. Wedding Moodboard CRUD
    const moodForm = new FormData();
    moodForm.append('image', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'inspo.png');
    moodForm.append('event_phase', 'wedding');
    moodForm.append('category', 'Decor');
    moodForm.append('title', 'Sage Green Pelaminan');
    moodForm.append('palette_hex', '#84a98c');
    moodForm.append('notes', 'Soft floral arch');

    const moodAdd = await request('POST', '/api/wedding/moodboard', {
      body: moodForm,
      isFormData: true
    });
    assert.equal(moodAdd.status, 201, `Moodboard add failed: ${JSON.stringify(moodAdd.data)}`);
    const moodId = moodAdd.data.item.id;
    assert.equal(moodAdd.data.item.palette_hex, '#84a98c');

    const moodList = await request('GET', '/api/wedding/moodboard');
    assert.equal(moodList.status, 200);
    assert.ok(moodList.data.items.some((m) => m.id === moodId));

    const moodDel = await request('DELETE', `/api/wedding/moodboard/${moodId}`);
    assert.equal(moodDel.status, 200);

    // 3. Wedding Rundown Seed & CRUD
    const runSeed = await request('POST', '/api/wedding/rundown/seed-defaults', {
      body: { event_phase: 'lamaran' }
    });
    assert.equal(runSeed.status, 201);
    assert.ok(runSeed.data.count >= 5);

    const runAdd = await request('POST', '/api/wedding/rundown', {
      body: {
        event_phase: 'akad',
        start_time: '08:00',
        end_time: '08:30',
        title: 'Prosesi Ijab Qobul',
        pic: 'Penghulu & Keluarga',
        location: 'Masjid Utama',
        notes: 'Siapkan mahar & cincin'
      }
    });
    assert.equal(runAdd.status, 201);
    const runId = runAdd.data.item.id;

    const runUpd = await request('PUT', `/api/wedding/rundown/${runId}`, {
      body: { title: 'Prosesi Ijab Qobul & Doa', end_time: '08:45' }
    });
    assert.equal(runUpd.status, 200);
    assert.equal(runUpd.data.item.title, 'Prosesi Ijab Qobul & Doa');

    const runList = await request('GET', '/api/wedding/rundown');
    assert.equal(runList.status, 200);
    assert.ok(runList.data.items.some((r) => r.id === runId));

    const runDel = await request('DELETE', `/api/wedding/rundown/${runId}`);
    assert.equal(runDel.status, 200);

    // 4. Vendor Comparison fields & Payment Due-Date Reminders
    const due3Days = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const venAdd = await request('POST', '/api/wedding/vendors', {
      body: {
        name: 'Sasono Ballroom',
        category: 'Venue',
        event_phase: 'wedding',
        status: 'dp_paid',
        total_price: 50000000,
        paid_amount: 15000000,
        pax_included: 500,
        rating: 5,
        pros: 'Parkir luas, AC dingin, free photobooth',
        cons: 'Charge listrik 2jt',
        due_date: due3Days
      }
    });
    assert.equal(venAdd.status, 201, `Vendor add failed: ${JSON.stringify(venAdd.data)}`);
    const venId = venAdd.data.vendor.id;
    assert.equal(Number(venAdd.data.vendor.pax_included), 500);
    assert.equal(Number(venAdd.data.vendor.rating), 5);
    assert.equal(venAdd.data.vendor.pros, 'Parkir luas, AC dingin, free photobooth');

    // Trigger due-date reminder check (should fire 7d reminder once, then 0 on repeat)
    const rem1 = await request('POST', '/api/wedding/vendors/check-reminders', { body: {} });
    assert.equal(rem1.status, 200);
    assert.ok(rem1.data.triggeredCount >= 1, `Expected reminder to trigger, got: ${JSON.stringify(rem1.data)}`);

    const rem2 = await request('POST', '/api/wedding/vendors/check-reminders', { body: {} });
    assert.equal(rem2.status, 200);
    assert.equal(rem2.data.triggeredCount, 0, 'Reminder should not spam on immediate retry');

    // Cleanup test rows
    await request('DELETE', `/api/wedding/vendors/${venId}`);
    await request('DELETE', `/api/wedding/seserahan/${sesId}`);
    await getDb().query('DELETE FROM wedding_transactions WHERE id = $1', [syncRes1.data.transaction.id]);
    await getDb().query('DELETE FROM wedding_rundown');
    await getDb().query('DELETE FROM wedding_moodboard');
  });

  await t.test('17. Platform Polish & New Modules (Trash Bin, Notifications/Prefs, Calendar .ics, Public RSVP, Angpao Sync & Seating Tables)', async () => {
    // --- A. Soft-Delete / Trash Bin (Create -> Delete -> List -> Restore -> Permanent Delete) ---
    const trashVendorRes = await request('POST', '/api/wedding/vendors', {
      body: { name: 'Trash Test Florist', category: 'Decor', total_price: 5000000 }
    });
    assert.equal(trashVendorRes.status, 201);
    const trashVendorId = trashVendorRes.data.vendor.id;

    const delToTrashRes = await request('DELETE', `/api/wedding/vendors/${trashVendorId}`);
    assert.equal(delToTrashRes.status, 200);

    const listTrashRes = await request('GET', '/api/reports/trash');
    assert.equal(listTrashRes.status, 200);
    assert.equal(listTrashRes.data.retentionDays, 7);
    const trashItem = listTrashRes.data.items.find((i) => i.entity_type === 'vendor' && i.label.includes('Trash Test Florist'));
    assert.ok(trashItem, 'Deleted vendor should appear in Trash Bin');

    const restoreRes = await request('POST', `/api/reports/trash/${trashItem.id}/restore`, { body: {} });
    assert.equal(restoreRes.status, 200);
    const restoredVendorId = restoreRes.data.restored?.id;
    assert.ok(restoredVendorId, 'Vendor should be restored with a valid id');

    // Delete again and permanently purge from Trash
    await request('DELETE', `/api/wedding/vendors/${restoredVendorId}`);
    const listTrash2 = await request('GET', '/api/reports/trash');
    const trashItem2 = listTrash2.data.items.find((i) => i.entity_type === 'vendor' && i.label.includes('Trash Test Florist'));
    assert.ok(trashItem2);
    const permDelRes = await request('DELETE', `/api/reports/trash/${trashItem2.id}`);
    assert.equal(permDelRes.status, 200);

    // --- B. In-App Notifications Inbox & Granular Preferences ---
    const prefsGet1 = await request('GET', '/api/push/preferences');
    assert.equal(prefsGet1.status, 200);
    assert.equal(typeof prefsGet1.data.preferences.chat, 'boolean');

    const prefsPut = await request('PUT', '/api/push/preferences', {
      body: { stories: false, wedding: true }
    });
    assert.equal(prefsPut.status, 200);
    assert.equal(prefsPut.data.preferences.stories, false);
    assert.equal(prefsPut.data.preferences.wedding, true);

    const notifList = await request('GET', '/api/push/notifications');
    assert.equal(notifList.status, 200);
    assert.ok(Array.isArray(notifList.data.notifications));
    assert.equal(typeof notifList.data.unreadCount, 'number');

    const readAllRes = await request('POST', '/api/push/notifications/read-all', { body: {} });
    assert.equal(readAllRes.status, 200);

    // Reset preference back to true
    await request('PUT', '/api/push/preferences', { body: { stories: true } });

    // --- C. Calendar .ics Export ---
    await request('PUT', '/api/wedding/settings', {
      body: { engagement_date: '2027-06-15', wedding_date: '2027-12-20' }
    });
    const cookieHeader = getCookieHeader();
    const icsRes = await fetch(`${baseUrl}/api/wedding/calendar.ics`, { headers: { Cookie: cookieHeader } });
    assert.equal(icsRes.status, 200);
    const icsText = await icsRes.text();
    assert.ok(icsText.includes('BEGIN:VCALENDAR'), 'Should return valid RFC-5545 VCALENDAR');
    assert.ok(icsText.includes('20271220'), 'Should include wedding date');
    assert.ok(icsText.includes('20270615'), 'Should include engagement date');

    // --- D. Public RSVP (Both General Event Link + Personalized Guest Token) ---
    const rsvpSetRes = await request('PUT', '/api/wedding/rsvp-settings', {
      body: {
        rsvp_enabled: true,
        rsvp_venue: 'Grand Ballroom Jakarta',
        rsvp_event_time: '08:00 - 14:00 WIB',
        rsvp_message: 'See you on our big day!'
      }
    });
    assert.equal(rsvpSetRes.status, 200);
    const generalToken = rsvpSetRes.data.rsvp.rsvp_token;
    assert.ok(generalToken && generalToken.length >= 8, 'Should auto-generate general RSVP token');

    // Unauthenticated GET general RSVP link
    const pubGenGet = await fetch(`${baseUrl}/api/public/rsvp/${generalToken}`);
    assert.equal(pubGenGet.status, 200);
    const pubGenData = await pubGenGet.json();
    assert.equal(pubGenData.mode, 'general');
    assert.equal(pubGenData.event.venue, 'Grand Ballroom Jakarta');
    assert.equal(pubGenData.event.target_budget, undefined, 'Must NOT leak private budget fields');

    // Unauthenticated POST general RSVP submission
    const pubGenPost = await fetch(`${baseUrl}/api/public/rsvp/${generalToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Budi RSVP Test', side: 'mutual', status: 'confirmed', pax: 2, note: 'Congrats!' })
    });
    assert.equal(pubGenPost.status, 200);
    const pubGenPostData = await pubGenPost.json();
    assert.equal(pubGenPostData.guest.invitation_status, 'confirmed');
    assert.equal(Number(pubGenPostData.guest.pax), 2);

    // Personalized per-guest token
    const gCreateRes = await request('POST', '/api/wedding/guests', {
      body: { name: 'Sari VIP Guest', side: 'family', pax: 3, invitation_status: 'invited' }
    });
    assert.equal(gCreateRes.status, 201);
    const guestId = gCreateRes.data.guest.id;

    const tokRes = await request('POST', `/api/wedding/guests/${guestId}/rsvp-token`, { body: {} });
    assert.equal(tokRes.status, 200);
    const guestToken = tokRes.data.token;
    assert.ok(guestToken && guestToken.length >= 8);

    const pubGuestGet = await fetch(`${baseUrl}/api/public/rsvp/${guestToken}`);
    assert.equal(pubGuestGet.status, 200);
    const pubGuestData = await pubGuestGet.json();
    assert.equal(pubGuestData.mode, 'guest');
    assert.equal(pubGuestData.guest.name, 'Sari VIP Guest');

    const pubGuestPost = await fetch(`${baseUrl}/api/public/rsvp/${guestToken}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'confirmed', pax: 2, note: 'Pasti hadir!' })
    });
    assert.equal(pubGuestPost.status, 200);

    // Invalid token must return 404
    const badTokRes = await fetch(`${baseUrl}/api/public/rsvp/invalid_nonexistent_token_123`);
    assert.equal(badTokRes.status, 404);

    // --- E. Angpao / Gift Tracker + 1-Tap Sync to Wedding Ledger ---
    const giftUpdRes = await request('PUT', `/api/wedding/guests/${guestId}`, {
      body: { gift_type: 'transfer', gift_amount: 1500000, gift_note: 'BCA transfer', souvenir_count: 2 }
    });
    assert.equal(giftUpdRes.status, 200);
    assert.equal(Number(giftUpdRes.data.guest.gift_amount), 1500000);
    assert.equal(Number(giftUpdRes.data.guest.souvenir_count), 2);

    const giftSync1 = await request('POST', `/api/wedding/guests/${guestId}/sync-gift`, { body: {} });
    assert.equal(giftSync1.status, 201);
    assert.equal(Number(giftSync1.data.transaction.amount), 1500000);
    assert.equal(giftSync1.data.transaction.type, 'income');

    const giftSync2 = await request('POST', `/api/wedding/guests/${guestId}/sync-gift`, { body: {} });
    assert.equal(giftSync2.status, 200);
    assert.equal(giftSync2.data.alreadySynced, true);

    // --- F. Seating Tables CRUD & Guest Assignment ---
    const tblCreate = await request('POST', '/api/wedding/tables', {
      body: { name: 'VIP 1', zone: 'Front Stage', capacity: 8 }
    });
    assert.equal(tblCreate.status, 201);
    const tblId = tblCreate.data.table.id;

    const assignRes = await request('PUT', `/api/wedding/guests/${guestId}`, {
      body: { table_name: 'VIP 1' }
    });
    assert.equal(assignRes.status, 200);
    assert.equal(assignRes.data.guest.table_name, 'VIP 1');

    // Rename table -> guest's table_name follows
    const tblRename = await request('PUT', `/api/wedding/tables/${tblId}`, {
      body: { name: 'VIP Utama' }
    });
    assert.equal(tblRename.status, 200);
    const guestsAfterRename = await request('GET', '/api/wedding/guests');
    const gAfter = guestsAfterRename.data.guests.find((x) => x.id === guestId);
    assert.equal(gAfter.table_name, 'VIP Utama');

    const tblDel = await request('DELETE', `/api/wedding/tables/${tblId}`);
    assert.equal(tblDel.status, 200);

    // --- G. Shared Couple Calendar Journal & Calm Reminders ---
    await getDb().query('DELETE FROM couple_events');
    const seedCalmRes = await request('POST', '/api/wedding/couple-events/seed-defaults', { body: {} });
    assert.equal(seedCalmRes.status, 201);
    assert.ok(seedCalmRes.data.count >= 4, 'Should seed calm reminders');

    const ceAddRes = await request('POST', '/api/wedding/couple-events', {
      body: {
        title: 'First Anniversary Dinner',
        event_date: '2027-02-14',
        category: 'appreciation',
        content: 'Grateful for every moment together',
        is_pinned: false
      }
    });
    assert.equal(ceAddRes.status, 201);
    const ceId = ceAddRes.data.event.id;

    const cePinRes = await request('PATCH', `/api/wedding/couple-events/${ceId}/pin`, { body: {} });
    assert.equal(cePinRes.status, 200);
    assert.equal(cePinRes.data.event.is_pinned, true);

    const icsRes2 = await fetch(`${baseUrl}/api/wedding/calendar.ics`, { headers: { Cookie: cookieHeader } });
    const icsText2 = await icsRes2.text();
    assert.ok(icsText2.includes('First Anniversary Dinner'), 'ICS export should include couple_events');

    const ceDelRes = await request('DELETE', `/api/wedding/couple-events/${ceId}`);
    assert.equal(ceDelRes.status, 200);
    const ceTrash = await request('GET', '/api/reports/trash');
    assert.ok(ceTrash.data.items.some((i) => i.entity_type === 'couple_event' && i.label.includes('First Anniversary Dinner')));

    // --- H. Calendar Proof Attachments & WhatsApp-Style Chat (Location, Contact, Poll, Event Auto-Sync, Call, Save-to-Calendar) ---
    const proofEventRes = await request('POST', '/api/wedding/couple-events', {
      body: { title: 'Diskusi Jadwal', event_date: '2026-12-26', category: 'reflection', content: 'Kesepakatan bersama' }
    });
    assert.equal(proofEventRes.status, 201);
    const proofEvId = proofEventRes.data.event.id;

    const proofForm = new FormData();
    proofForm.append('file', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'chat-proof.png');
    const proofUpRes = await request('POST', `/api/wedding/couple-events/${proofEvId}/attachments`, {
      body: proofForm,
      isFormData: true
    });
    assert.equal(proofUpRes.status, 201, `Proof upload failed: ${JSON.stringify(proofUpRes.data)}`);
    assert.equal(proofUpRes.data.event.attachments.length, 1);

    // Find partner id from /api/chat
    const chatListRes = await request('GET', '/api/chat');
    assert.equal(chatListRes.status, 200);
    const partnerId = chatListRes.data.chats[0]?.id;
    assert.ok(partnerId, 'Need partner user for rich chat tests');

    // Location
    const locRes = await request('POST', `/api/chat/${partnerId}/rich`, {
      body: { kind: 'location', payload: { lat: -6.2088, lng: 106.8456, label: 'Jakarta Pusat' } }
    });
    assert.equal(locRes.status, 201);
    assert.equal(locRes.data.message.msg_kind, 'location');
    assert.ok(locRes.data.message.meta_json.mapsUrl.includes('-6.208800'));

    // Contact
    const contactRes = await request('POST', `/api/chat/${partnerId}/rich`, {
      body: { kind: 'contact', payload: { name: 'Vendor Catering', phone: '081234567890' } }
    });
    assert.equal(contactRes.status, 201);
    assert.equal(contactRes.data.message.msg_kind, 'contact');

    // Poll + live vote
    const pollRes = await request('POST', `/api/chat/${partnerId}/rich`, {
      body: { kind: 'poll', payload: { question: 'Makan malam?', options: ['Sate', 'Mie'] } }
    });
    assert.equal(pollRes.status, 201);
    const pollId = pollRes.data.message.id;
    const voteRes = await request('POST', `/api/chat/messages/${pollId}/vote`, {
      body: { optionIndex: 1 }
    });
    assert.equal(voteRes.status, 200);
    assert.equal(voteRes.data.meta_json.votes['1'].length, 1);

    // Event auto-synced straight into couple_events!
    const chatEvRes = await request('POST', `/api/chat/${partnerId}/rich`, {
      body: {
        kind: 'event',
        payload: { title: 'Bahas Catering Dari Chat', event_date: '2027-01-10', category: 'promise', content: 'Telpon vendor jam 19:00' }
      }
    });
    assert.equal(chatEvRes.status, 201);
    assert.ok(chatEvRes.data.message.meta_json.calendar_event_id, 'Chat event must auto-create calendar entry');

    // Call room (audio/video)
    const callRes = await request('POST', `/api/chat/${partnerId}/rich`, {
      body: { kind: 'call', payload: { call_type: 'video' } }
    });
    assert.equal(callRes.status, 201);
    assert.ok(callRes.data.message.meta_json.room_url.startsWith('https://meet.jit.si/Ours-'));

    // 1-Tap Save chat message to Calendar
    const saveCalRes = await request('POST', `/api/chat/messages/${locRes.data.message.id}/save-to-calendar`, {
      body: { title: 'Titik Ketemu', category: 'moment', event_date: '2027-01-11' }
    });
    assert.equal(saveCalRes.status, 201);
    assert.equal(saveCalRes.data.event.title, 'Titik Ketemu');

    // WhatsApp-style Partner Profile & Stored Chat Media/Links/Calls/Events
    const profMediaRes = await request('GET', `/api/chat/${partnerId}/profile-media`);
    assert.equal(profMediaRes.status, 200, `profile-media failed: ${JSON.stringify(profMediaRes.data)}`);
    assert.equal(profMediaRes.data.partner.id, partnerId);
    assert.ok(profMediaRes.data.stats.totalMessages >= 4);
    assert.ok(profMediaRes.data.links.some((l) => l.kind === 'location'));
    assert.ok(profMediaRes.data.events.length >= 1);
    assert.ok(profMediaRes.data.calls.length >= 1);

    // --- I. Native In-App WebRTC Call Signaling (/api/calls/*) ---
    const iceRes = await request('GET', '/api/calls/ice-config');
    assert.equal(iceRes.status, 200);
    assert.ok(Array.isArray(iceRes.data.iceServers) && iceRes.data.iceServers.length >= 1, 'Should return STUN servers');

    // Start an in-app video call from current user -> partnerId
    const startCallRes = await request('POST', '/api/calls/start', {
      body: {
        callee_id: partnerId,
        call_type: 'video',
        offer_sdp: JSON.stringify({ type: 'offer', sdp: 'v=0\r\nTEST-OFFER' })
      }
    });
    assert.equal(startCallRes.status, 201, `Start call failed: ${JSON.stringify(startCallRes.data)}`);
    const callId = startCallRes.data.call.id;
    const callMsgId = startCallRes.data.message.id;
    assert.equal(startCallRes.data.call.status, 'ringing');
    assert.equal(startCallRes.data.message.meta_json.in_app, true);
    assert.equal(startCallRes.data.message.meta_json.call_session_id, callId);
    assert.ok(startCallRes.data.push_info && typeof startCallRes.data.push_info === 'object', 'Should include push_info');

    // Caller should NOT see their own outgoing call as incoming
    const callerIncRes = await request('GET', '/api/calls/incoming');
    assert.equal(callerIncRes.status, 200);
    assert.equal(callerIncRes.data.incoming, null);

    // Caller posts an ICE candidate
    const callerCandRes = await request('POST', `/api/calls/${callId}/candidate`, {
      body: { candidate: { candidate: 'candidate:1 1 udp 1234 127.0.0.1 5000 typ host' } }
    });
    assert.equal(callerCandRes.status, 200);

    // Sign a partner cookie to test callee-side signaling flow
    const jwt = require('jsonwebtoken');
    const partnerRow = (await getDb().query('SELECT id, username, is_admin FROM users WHERE id = $1', [partnerId])).rows[0];
    const partnerToken = jwt.sign(
      { id: partnerRow.id, username: partnerRow.username, is_admin: partnerRow.is_admin },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );
    const partnerCookie = `access_token=${partnerToken}`;

    // Callee polls incoming -> sees ringing call
    const calleeIncRes = await fetch(`${baseUrl}/api/calls/incoming`, {
      headers: { Cookie: partnerCookie }
    });
    assert.equal(calleeIncRes.status, 200);
    const calleeIncData = await calleeIncRes.json();
    assert.equal(calleeIncData.incoming?.id, callId);

    // Caller cannot answer their own call (403)
    const selfAnsRes = await request('POST', `/api/calls/${callId}/answer`, {
      body: { answer_sdp: JSON.stringify({ type: 'answer', sdp: 'v=0\r\nBAD' }) }
    });
    assert.equal(selfAnsRes.status, 403);

    // Callee answers call with SDP answer
    const calleeAnsRes = await fetch(`${baseUrl}/api/calls/${callId}/answer`, {
      method: 'POST',
      headers: { Cookie: partnerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ answer_sdp: JSON.stringify({ type: 'answer', sdp: 'v=0\r\nTEST-ANSWER' }) })
    });
    assert.equal(calleeAnsRes.status, 200);
    const calleeAnsData = await calleeAnsRes.json();
    assert.equal(calleeAnsData.call.status, 'accepted');

    // Callee posts ICE candidate
    const calleeCandRes = await fetch(`${baseUrl}/api/calls/${callId}/candidate`, {
      method: 'POST',
      headers: { Cookie: partnerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate: { candidate: 'candidate:2 1 udp 1234 127.0.0.1 6000 typ host' } })
    });
    assert.equal(calleeCandRes.status, 200);

    // Caller polls /:id and sees answer + both candidates
    const callStateRes = await request('GET', `/api/calls/${callId}`);
    assert.equal(callStateRes.status, 200);
    assert.equal(callStateRes.data.call.status, 'accepted');
    assert.ok(callStateRes.data.call.answer_sdp.includes('TEST-ANSWER'));
    assert.equal(callStateRes.data.call.caller_candidates.length, 1);
    assert.equal(callStateRes.data.call.callee_candidates.length, 1);

    // End call -> updates call_sessions and matching chat message meta_json
    const endCallRes = await request('POST', `/api/calls/${callId}/status`, {
      body: { status: 'ended' }
    });
    assert.equal(endCallRes.status, 200);
    assert.equal(endCallRes.data.call.status, 'ended');
    assert.ok(typeof endCallRes.data.duration_sec === 'number' && endCallRes.data.duration_sec >= 0);

    const updatedBubble = (await getDb().query('SELECT meta_json FROM messages WHERE id = $1', [callMsgId])).rows[0];
    assert.equal(updatedBubble.meta_json.call_status, 'ended');

    // Second call -> callee declines
    const startCall2Res = await request('POST', '/api/calls/start', {
      body: { callee_id: partnerId, call_type: 'audio', offer_sdp: JSON.stringify({ type: 'offer', sdp: 'v=0\r\nOFFER2' }) }
    });
    assert.equal(startCall2Res.status, 201);
    const call2Id = startCall2Res.data.call.id;
    const call2MsgId = startCall2Res.data.message.id;
    const declineRes = await fetch(`${baseUrl}/api/calls/${call2Id}/status`, {
      method: 'POST',
      headers: { Cookie: partnerCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'declined' })
    });
    assert.equal(declineRes.status, 200);
    const declinedBubble = (await getDb().query('SELECT meta_json FROM messages WHERE id = $1', [call2MsgId])).rows[0];
    assert.equal(declinedBubble.meta_json.call_status, 'declined');

    // Cleanup test records
    await getDb().query('DELETE FROM call_sessions WHERE id = ANY($1::int[])', [[callId, call2Id]]);
    await getDb().query('DELETE FROM messages WHERE id = ANY($1::int[])', [
      [locRes.data.message.id, contactRes.data.message.id, pollId, chatEvRes.data.message.id, callRes.data.message.id, callMsgId, call2MsgId]
    ]);
    await getDb().query('DELETE FROM couple_events');
    await getDb().query('DELETE FROM wedding_transactions WHERE id = $1', [giftSync1.data.transaction.id]);
    await getDb().query("DELETE FROM wedding_guests WHERE name IN ('Budi RSVP Test', 'Sari VIP Guest')");
    await getDb().query('DELETE FROM trash_items');
    await getDb().query("UPDATE wedding_settings SET rsvp_enabled = FALSE, rsvp_token = NULL, rsvp_venue = '', rsvp_event_time = '', rsvp_message = '', engagement_date = NULL, wedding_date = NULL");
  });

  await t.test('18. Fase 1 Super-App (Global Search, KUA Document Vault, Focus This Week, Meeting Sync & Public WO Link)', async () => {
    await getDb().query('DELETE FROM wedding_documents');

    // --- A. KUA Document Vault (Seed + Multipart Upload + Update + Trash Restore) ---
    const seedKuaRes = await request('POST', '/api/wedding/documents/seed-kua', { body: {} });
    assert.equal(seedKuaRes.status, 201, `seed-kua failed: ${JSON.stringify(seedKuaRes.data)}`);
    assert.ok(seedKuaRes.data.count >= 8, 'Should seed Indonesian KUA checklist');

    const dueSoon = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];
    const docForm = new FormData();
    docForm.append('title', 'Kontrak Katering Grand Test');
    docForm.append('category', 'vendor_contract');
    docForm.append('event_phase', 'wedding');
    docForm.append('status', 'in_progress');
    docForm.append('owner', 'together');
    docForm.append('due_date', dueSoon);
    docForm.append('notes', 'DP 30% sudah dibayar');
    docForm.append('file', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'kontrak.png');

    const docAddRes = await request('POST', '/api/wedding/documents', {
      body: docForm,
      isFormData: true
    });
    assert.equal(docAddRes.status, 201, `Doc upload failed: ${JSON.stringify(docAddRes.data)}`);
    const docId = docAddRes.data.document.id;
    assert.ok(docAddRes.data.document.file_path, 'Uploaded document should have file_path');

    const docListRes = await request('GET', '/api/wedding/documents');
    assert.equal(docListRes.status, 200);
    assert.ok(docListRes.data.summary.total >= 9);

    const docUpdRes = await request('PUT', `/api/wedding/documents/${docId}`, {
      body: { status: 'ready' }
    });
    assert.equal(docUpdRes.status, 200);
    assert.equal(docUpdRes.data.document.status, 'ready');

    // Delete -> Trash -> Restore
    const docDelRes = await request('DELETE', `/api/wedding/documents/${docId}`);
    assert.equal(docDelRes.status, 200);
    const trashRes = await request('GET', '/api/reports/trash');
    const docTrash = trashRes.data.items.find((i) => i.entity_type === 'wedding_document' && i.label.includes('Kontrak Katering Grand Test'));
    assert.ok(docTrash, 'Deleted wedding_document should appear in 7-day Trash');
    const docRestoreRes = await request('POST', `/api/reports/trash/${docTrash.id}/restore`, { body: {} });
    assert.equal(docRestoreRes.status, 200);
    const restoredDocId = docRestoreRes.data.restored?.id;
    assert.ok(restoredDocId);

    // --- B. Global Search (Auth required + Cross-module hits) ---
    const unauthSearch = await fetch(`${baseUrl}/api/search?q=Kontrak`);
    assert.equal(unauthSearch.status, 401, 'Global search must require authentication');

    const searchRes = await request('GET', '/api/search?q=Kontrak%20Katering');
    assert.equal(searchRes.status, 200, `Search failed: ${JSON.stringify(searchRes.data)}`);
    assert.ok(searchRes.data.total >= 1);
    assert.ok(searchRes.data.results.documents.some((d) => d.title.includes('Kontrak Katering Grand Test')));

    // --- C. Meeting -> Calendar & Bulk Sync Actions -> Checklist ---
    const noteRes = await request('POST', '/api/wedding/notes', {
      body: {
        topic: 'Rapat Technical Meeting WO',
        note_type: 'meeting',
        event_phase: 'wedding',
        meeting_date: dueSoon,
        location: 'Hotel Ballroom',
        decisions: 'Gladi bersih mulai jam 15:00',
        action_items: [
          { id: 'act-tm-1', text: 'Kirim playlist akad ke band', assigned_to: 'Hafi', due_date: dueSoon, done: false },
          { id: 'act-tm-2', text: 'Konfirmasi jumlah porsi VIP', assigned_to: 'Lila', due_date: dueSoon, done: false }
        ]
      }
    });
    assert.equal(noteRes.status, 201);
    const noteId = noteRes.data.note.id;

    const toCalRes = await request('POST', `/api/wedding/notes/${noteId}/to-calendar`, { body: {} });
    assert.equal(toCalRes.status, 201, `to-calendar failed: ${JSON.stringify(toCalRes.data)}`);
    assert.ok(toCalRes.data.event?.id);

    const syncAllRes1 = await request('POST', `/api/wedding/notes/${noteId}/sync-all-actions`, { body: {} });
    assert.equal(syncAllRes1.status, 201, `sync-all-actions failed: ${JSON.stringify(syncAllRes1.data)}`);
    assert.equal(syncAllRes1.data.syncedCount, 2);

    // Second bulk sync must be idempotent (0 newly synced)
    const syncAllRes2 = await request('POST', `/api/wedding/notes/${noteId}/sync-all-actions`, { body: {} });
    assert.equal(syncAllRes2.status, 200);
    assert.equal(syncAllRes2.data.syncedCount, 0);

    // --- D. Overview documentsSummary & focusThisWeek ---
    const ovRes = await request('GET', '/api/wedding/overview');
    assert.equal(ovRes.status, 200);
    assert.ok(ovRes.data.documentsSummary && ovRes.data.documentsSummary.total >= 9);
    assert.ok(Array.isArray(ovRes.data.focusThisWeek) && ovRes.data.focusThisWeek.length >= 1, 'focusThisWeek should list upcoming synced tasks/events');

    // --- E. Public Read-Only WO / Committee Share Link (Strict Privacy Allowlist) ---
    const woVenRes = await request('POST', '/api/wedding/vendors', {
      body: {
        name: 'WO Test Catering',
        category: 'Catering',
        status: 'dp_paid',
        contact_info: '081299998888',
        total_price: 88000000,
        paid_amount: 25000000,
        notes: 'RAHASIA HARGA NEGOSIASI'
      }
    });
    assert.equal(woVenRes.status, 201);
    const woVenId = woVenRes.data.vendor.id;

    const woGuestRes = await request('POST', '/api/wedding/guests', {
      body: {
        name: 'Pak Haji WO Test',
        side: 'family',
        pax: 4,
        invitation_status: 'confirmed',
        gift_amount: 5000000,
        gift_note: 'RAHASIA ANGPAO',
        notes: 'RAHASIA CATATAN TAMU'
      }
    });
    assert.equal(woGuestRes.status, 201);
    const woGuestId = woGuestRes.data.guest.id;

    const woEnableRes = await request('PUT', '/api/wedding/settings', {
      body: { wo_share_enabled: true }
    });
    assert.equal(woEnableRes.status, 200);
    const woToken = woEnableRes.data.settings.wo_share_token;
    assert.ok(woToken && woToken.length >= 16, 'Should auto-generate secure wo_share_token');

    // Unauthenticated GET /api/public/wo/:token
    const pubWoRes = await fetch(`${baseUrl}/api/public/wo/${woToken}`);
    assert.equal(pubWoRes.status, 200);
    const pubWoData = await pubWoRes.json();
    const serialized = JSON.stringify(pubWoData);
    assert.ok(pubWoData.vendors.some((v) => v.name === 'WO Test Catering' && v.contact_info === '081299998888'));
    assert.ok(pubWoData.guests.some((g) => g.name === 'Pak Haji WO Test'));
    // Strict privacy assertions — NEVER leak prices, payments, budgets, angpao, or private notes
    assert.equal(pubWoData.event.target_budget, undefined);
    assert.ok(!serialized.includes('88000000'), 'Must NOT leak vendor total_price');
    assert.ok(!serialized.includes('25000000'), 'Must NOT leak vendor paid_amount');
    assert.ok(!serialized.includes('RAHASIA HARGA NEGOSIASI'), 'Must NOT leak vendor private notes');
    assert.ok(!serialized.includes('5000000'), 'Must NOT leak guest gift_amount');
    assert.ok(!serialized.includes('RAHASIA ANGPAO'), 'Must NOT leak guest gift_note');
    assert.ok(!serialized.includes('RAHASIA CATATAN TAMU'), 'Must NOT leak guest private notes');

    // Invalid token -> 404
    const badWoRes = await fetch(`${baseUrl}/api/public/wo/invalid_wo_token_xyz`);
    assert.equal(badWoRes.status, 404);

    // Disable WO share -> old token immediately returns 404
    await request('PUT', '/api/wedding/settings', { body: { wo_share_enabled: false } });
    const disabledWoRes = await fetch(`${baseUrl}/api/public/wo/${woToken}`);
    assert.equal(disabledWoRes.status, 404);

    // Cleanup Fase 1 test data
    await getDb().query('DELETE FROM wedding_documents');
    await getDb().query('DELETE FROM wedding_vendors WHERE id = $1', [woVenId]);
    await getDb().query('DELETE FROM wedding_guests WHERE id = $1', [woGuestId]);
    await getDb().query('DELETE FROM wedding_notes WHERE id = $1', [noteId]);
    await getDb().query('DELETE FROM couple_events WHERE id = $1', [toCalRes.data.event.id]);
    await getDb().query("DELETE FROM wedding_tasks WHERE title IN ('Kirim playlist akad ke band', 'Konfirmasi jumlah porsi VIP')");
    await getDb().query('DELETE FROM trash_items');
    await getDb().query('UPDATE wedding_settings SET wo_share_enabled = FALSE, wo_share_token = NULL');
  });

  await t.test('19. Fase 2 Super-App (Custom Couple Stickers, Daily Couple Mood & Server-Locked Time Capsules)', async () => {
    await getDb().query('DELETE FROM chat_stickers');
    await getDb().query('DELETE FROM time_capsules');

    // --- A. Daily Couple Mood (WIB per-day reset + Calendar History Sync with H/L initials) ---
    await getDb().query('DELETE FROM daily_mood_logs');
    const moodPutRes = await request('PUT', '/api/profile/mood', {
      body: { mood_emoji: '🥰', mood_text: 'Lagi kangen sambil kerja' }
    });
    assert.equal(moodPutRes.status, 200, `Mood update failed: ${JSON.stringify(moodPutRes.data)}`);
    assert.equal(moodPutRes.data.mood.mood_emoji, '🥰');
    assert.ok(moodPutRes.data.mood.mood_date);

    const moodGetRes = await request('GET', '/api/profile/mood');
    assert.equal(moodGetRes.status, 200);
    const meMood = moodGetRes.data.moods.find((m) => m.is_me);
    assert.equal(meMood?.mood_emoji, '🥰');
    assert.equal(meMood?.mood_text, 'Lagi kangen sambil kerja');
    assert.ok(['H', 'L'].includes(meMood?.initial) || meMood?.initial?.length === 1);

    const moodHistRes = await request('GET', '/api/profile/mood/history');
    assert.equal(moodHistRes.status, 200);
    assert.ok(moodHistRes.data.logs.some((l) => l.mood_emoji === '🥰' && l.mood_text === 'Lagi kangen sambil kerja'));
    assert.ok(moodHistRes.data.people.length >= 2);

    // Clear today's mood -> removes today's mood log
    const moodClearRes = await request('PUT', '/api/profile/mood', {
      body: { mood_emoji: null, mood_text: '' }
    });
    assert.equal(moodClearRes.status, 200);
    assert.equal(moodClearRes.data.mood.mood_emoji, null);

    // --- B. Custom Couple Stickers (Upload -> List -> Send in Chat -> Partner Profile Media -> Delete) ---
    const stForm = new FormData();
    stForm.append('sticker', new Blob([SAMPLE_PNG_BUFFER], { type: 'image/png' }), 'peluk.png');
    stForm.append('label', 'Peluk');

    const stUpRes = await request('POST', '/api/chat/stickers', {
      body: stForm,
      isFormData: true
    });
    assert.equal(stUpRes.status, 201, `Sticker upload failed: ${JSON.stringify(stUpRes.data)}`);
    const stickerId = stUpRes.data.sticker.id;
    assert.ok(stUpRes.data.sticker.file_path);

    const stListRes = await request('GET', '/api/chat/stickers');
    assert.equal(stListRes.status, 200);
    assert.ok(stListRes.data.stickers.some((s) => s.id === stickerId));

    const chatListRes = await request('GET', '/api/chat');
    const partnerId = chatListRes.data.chats[0]?.id;
    assert.ok(partnerId);

    const sendStRes = await request('POST', `/api/chat/${partnerId}/rich`, {
      body: { kind: 'sticker', payload: { sticker_id: stickerId } }
    });
    assert.equal(sendStRes.status, 201, `Send sticker failed: ${JSON.stringify(sendStRes.data)}`);
    assert.equal(sendStRes.data.message.msg_kind, 'sticker');
    assert.equal(sendStRes.data.message.meta_json.file_path, stUpRes.data.sticker.file_path);

    const profRes = await request('GET', `/api/chat/${partnerId}/profile-media`);
    assert.equal(profRes.status, 200);
    assert.ok(profRes.data.stats.stickersCount >= 1);
    assert.ok(profRes.data.stickers.some((s) => s.file_path === stUpRes.data.sticker.file_path));

    const stDelRes = await request('DELETE', `/api/chat/stickers/${stickerId}`);
    assert.equal(stDelRes.status, 200);

    // --- C. Time Capsule Letters (Strict Server-Side Lock + Unlock + Trash Restore) ---
    const futureDate = new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0];
    const pastDate = new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0];

    const lockedCreate = await request('POST', '/api/wedding/capsules', {
      body: {
        title: 'Surat Hari Akad',
        content: 'RAHASIA MASA DEPAN TIDAK BOLEH BOCOR',
        unlock_date: futureDate
      }
    });
    assert.equal(lockedCreate.status, 201, `Create locked capsule failed: ${JSON.stringify(lockedCreate.data)}`);
    const lockedId = lockedCreate.data.capsule.id;
    assert.equal(lockedCreate.data.capsule.is_locked, true);
    assert.equal(lockedCreate.data.capsule.content, null, 'Locked capsule creation must NOT return content');

    const unlockedCreate = await request('POST', '/api/wedding/capsules', {
      body: {
        title: 'Surat Sudah Terbuka',
        content: 'Selamat membuka surat cinta kita!',
        unlock_date: pastDate
      }
    });
    assert.equal(unlockedCreate.status, 201);
    const unlockedId = unlockedCreate.data.capsule.id;

    // List capsules: locked capsule must withhold content over the wire; unlocked must show it
    const capListRes = await request('GET', '/api/wedding/capsules');
    assert.equal(capListRes.status, 200);
    const lockedItem = capListRes.data.capsules.find((c) => c.id === lockedId);
    const unlockedItem = capListRes.data.capsules.find((c) => c.id === unlockedId);
    assert.equal(lockedItem.is_locked, true);
    assert.equal(lockedItem.content, null, 'Locked capsule content MUST remain null until unlock_date');
    assert.ok(!JSON.stringify(capListRes.data).includes('RAHASIA MASA DEPAN TIDAK BOLEH BOCOR'));
    assert.equal(unlockedItem.is_locked, false);
    assert.equal(unlockedItem.content, 'Selamat membuka surat cinta kita!');

    // Attempt to open locked capsule early -> must be rejected with 403
    const earlyOpen = await request('POST', `/api/wedding/capsules/${lockedId}/open`, { body: {} });
    assert.equal(earlyOpen.status, 403);

    // Open unlocked capsule -> 200 + sets opened_at
    const okOpen = await request('POST', `/api/wedding/capsules/${unlockedId}/open`, { body: {} });
    assert.equal(okOpen.status, 200);
    assert.ok(okOpen.data.capsule.opened_at);

    // Delete -> 7-day Trash -> Restore
    const capDelRes = await request('DELETE', `/api/wedding/capsules/${unlockedId}`);
    assert.equal(capDelRes.status, 200);
    const trashList = await request('GET', '/api/reports/trash');
    const capTrash = trashList.data.items.find((i) => i.entity_type === 'time_capsule' && i.label.includes('Surat Sudah Terbuka'));
    assert.ok(capTrash, 'Deleted time_capsule should appear in 7-day Trash');
    const capRestore = await request('POST', `/api/reports/trash/${capTrash.id}/restore`, { body: {} });
    assert.equal(capRestore.status, 200);

    // Cleanup Fase 2 test data
    await getDb().query('DELETE FROM messages WHERE id = $1', [sendStRes.data.message.id]);
    await getDb().query('DELETE FROM chat_stickers');
    await getDb().query('DELETE FROM time_capsules');
    await getDb().query('DELETE FROM trash_items');
  });

  await t.test('20. App Version Manifest, Android APK Hosting & Push VAPID No-Cache', async () => {
    const vapidRes = await request('GET', '/api/push/vapid-public-key');
    assert.equal(vapidRes.status, 200);
    assert.ok(vapidRes.data.publicKey && vapidRes.data.publicKey.length > 40);
    assert.match(vapidRes.headers.get('cache-control') || '', /no-store/i);

    const verRes = await request('GET', '/api/app/version');
    assert.equal(verRes.status, 200);
    assert.match(verRes.headers.get('cache-control') || '', /no-store/i);
    assert.equal(verRes.data.appName, 'Ours');
    assert.ok(verRes.data.webVersion);
    assert.ok(verRes.data.apkVersionCode >= 1);
    assert.equal(verRes.data.apkDownloadUrl, '/downloads/Ours-latest.apk');
    assert.equal(verRes.data.apkAvailable, true, 'Ours-latest.apk should be present and served');
    assert.ok(verRes.data.apkSizeBytes > 50000, 'APK size should be a valid non-trivial binary');

    const apkHttpRes = await fetch(`${baseUrl}/downloads/Ours-latest.apk`);
    assert.equal(apkHttpRes.status, 200);
    assert.match(apkHttpRes.headers.get('content-type') || '', /application\/vnd\.android\.package-archive/i);
    assert.match(apkHttpRes.headers.get('cache-control') || '', /no-store/i);
    const apkBuf = Buffer.from(await apkHttpRes.arrayBuffer());
    assert.equal(apkBuf[0], 0x50); // 'P'
    assert.equal(apkBuf[1], 0x4b); // 'K' (ZIP/APK signature)
    assert.equal(apkBuf.length, verRes.data.apkSizeBytes);
  });

  await t.test('21. Security Hardening (SVG/HTML Upload Block, Password Change Revocation, Public NoIndex/NoStore & Security Headers)', async () => {
    // 1. Security headers on API responses
    const healthRes = await request('GET', '/api/health');
    assert.equal(healthRes.status, 200);
    assert.ok(healthRes.headers.get('permissions-policy'), 'Permissions-Policy header must be present');

    // 2. Reject SVG uploads (even though MIME starts with image/)
    const svgForm = new FormData();
    svgForm.append('avatar', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/svg+xml' }), 'xss.svg');
    const svgRes = await request('PUT', '/api/profile', { body: svgForm, isFormData: true });
    assert.equal(svgRes.status, 400, `SVG upload must be rejected with 400, got ${svgRes.status}`);

    // 3. Reject disguised HTML/script pretending to be image/jpeg
    const fakeImgForm = new FormData();
    fakeImgForm.append('avatar', new Blob(['<html><body><script>alert(1)</script></body></html>'], { type: 'image/jpeg' }), 'fake.jpg');
    const fakeImgRes = await request('PUT', '/api/profile', { body: fakeImgForm, isFormData: true });
    assert.equal(fakeImgRes.status, 400, `Disguised HTML upload must be rejected with 400, got ${fakeImgRes.status}`);

    // 4. Public WO & RSVP endpoints must emit X-Robots-Tag: noindex, nofollow & Cache-Control: no-store
    const woRes = await request('GET', '/api/public/wo/invalid_token_123456');
    assert.equal(woRes.status, 404);
    assert.match(woRes.headers.get('x-robots-tag') || '', /noindex/i);
    assert.match(woRes.headers.get('cache-control') || '', /no-store/i);

    const rsvpRes = await request('GET', '/api/public/rsvp/invalid_token_123456');
    assert.equal(rsvpRes.status, 404);
    assert.match(rsvpRes.headers.get('x-robots-tag') || '', /noindex/i);
    assert.match(rsvpRes.headers.get('cache-control') || '', /no-store/i);

    // 5. Changing password must revoke any previously issued refresh_token
    const oldRefreshToken = cookies.refresh_token;
    assert.ok(oldRefreshToken, 'Should have active refresh_token before password change');

    const pwRes1 = await request('PUT', '/api/auth/password', {
      body: { currentPassword: 'sayanglila', newPassword: 'sayanglila_new2027' }
    });
    assert.equal(pwRes1.status, 200);

    // Attempting to reuse old refresh token must fail with 401
    const staleRefreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: { Cookie: `refresh_token=${oldRefreshToken}` }
    });
    assert.equal(staleRefreshRes.status, 401, 'Old refresh_token must be revoked after password change');

    // Restore original password so test suite remains repeatable
    const pwRes2 = await request('PUT', '/api/auth/password', {
      body: { currentPassword: 'sayanglila_new2027', newPassword: 'sayanglila' }
    });
    assert.equal(pwRes2.status, 200);
  });

  await t.test('22. Logout', async () => {
    const logoutRes = await request('POST', '/api/auth/logout');
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await request('GET', '/api/auth/me');
    assert.equal(meAfterLogout.status, 401);
  });
});
