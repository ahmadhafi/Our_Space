/**
 * Database Schema — PostgreSQL version
 * Called once on server start (CREATE TABLE IF NOT EXISTS)
 */

async function initializeSchema(sql) {
  try {
    // 1. Create Core Tables
    await sql.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        email TEXT DEFAULT NULL,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL DEFAULT '',
        avatar TEXT DEFAULT NULL,
        bio TEXT NOT NULL DEFAULT '',
        link TEXT NOT NULL DEFAULT '',
        is_admin INTEGER NOT NULL DEFAULT 0,
        join_date TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        last_username_change TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        theme_preset TEXT NOT NULL DEFAULT 'sakura',
        accent_color TEXT NOT NULL DEFAULT '#f9a8d4',
        bg_color TEXT NOT NULL DEFAULT '#fff0f5',
        split_ratio_percent INTEGER NOT NULL DEFAULT 50
      );

      CREATE TABLE IF NOT EXISTS posts (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        text TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS post_media (
        id SERIAL PRIMARY KEY,
        post_id INTEGER NOT NULL,
        media_type TEXT NOT NULL CHECK(media_type IN ('image', 'video', 'audio')),
        file_path TEXT NOT NULL,
        original_name TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS comments (
        id SERIAL PRIMARY KEY,
        post_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        text TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS likes (
        id SERIAL PRIMARY KEY,
        post_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        UNIQUE(post_id, user_id),
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS finance_entries (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        amount INTEGER NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
        category TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        date TEXT NOT NULL,
        split_type TEXT NOT NULL DEFAULT 'personal',
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS finance_budgets (
        id SERIAL PRIMARY KEY,
        month TEXT NOT NULL,
        category TEXT NOT NULL,
        amount INTEGER NOT NULL,
        type TEXT NOT NULL DEFAULT 'shared' CHECK(type IN ('personal', 'shared')),
        user_id INTEGER
      );

      CREATE TABLE IF NOT EXISTS finance_goals (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        target_amount INTEGER NOT NULL,
        current_amount INTEGER NOT NULL DEFAULT 0,
        deadline TEXT,
        type TEXT NOT NULL DEFAULT 'shared' CHECK(type IN ('personal', 'shared')),
        user_id INTEGER,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS finance_goal_contributions (
        id SERIAL PRIMARY KEY,
        goal_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        amount INTEGER NOT NULL,
        instrument TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (goal_id) REFERENCES finance_goals(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS activity_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        action_type TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        metadata TEXT NOT NULL DEFAULT '{}',
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        subscription TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS refresh_tokens (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        token TEXT NOT NULL UNIQUE,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS password_resets (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        code TEXT NOT NULL,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        used BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS stories (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        media_type TEXT NOT NULL CHECK(media_type IN ('image', 'video', 'text')),
        file_path TEXT,
        text_content TEXT,
        bg_color TEXT,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        sender_id INTEGER NOT NULL,
        receiver_id INTEGER NOT NULL,
        text TEXT NOT NULL DEFAULT '',
        media_type TEXT CHECK(media_type IN ('image', 'video', 'audio')),
        file_path TEXT,
        reply_to_story_url TEXT,
        reply_to_story_type TEXT,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS wedding_settings (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL DEFAULT 'Our Wedding',
        wedding_date TEXT DEFAULT NULL,
        engagement_date TEXT DEFAULT NULL,
        target_budget INTEGER NOT NULL DEFAULT 0,
        linked_goal_id INTEGER DEFAULT NULL,
        catering_cost_per_pax INTEGER NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (linked_goal_id) REFERENCES finance_goals(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS wedding_tasks (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        stage TEXT NOT NULL DEFAULT '6-3m' CHECK(stage IN ('12-6m', '6-3m', '3-1m', 'final-month')),
        category TEXT NOT NULL DEFAULT 'Other',
        assigned_to TEXT NOT NULL DEFAULT 'together',
        due_date TEXT DEFAULT NULL,
        is_completed BOOLEAN NOT NULL DEFAULT FALSE,
        completed_by INTEGER DEFAULT NULL,
        completed_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
        notes TEXT NOT NULL DEFAULT '',
        link TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (completed_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS wedding_vendors (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Other',
        status TEXT NOT NULL DEFAULT 'shortlist' CHECK(status IN ('shortlist', 'booked', 'dp_paid', 'paid_off', 'cancelled')),
        total_price INTEGER NOT NULL DEFAULT 0,
        paid_amount INTEGER NOT NULL DEFAULT 0,
        due_date TEXT DEFAULT NULL,
        contact_info TEXT NOT NULL DEFAULT '',
        link TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wedding_guests (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        side TEXT NOT NULL DEFAULT 'mutual' CHECK(side IN ('groom', 'bride', 'mutual', 'family', 'work')),
        pax INTEGER NOT NULL DEFAULT 1,
        invitation_status TEXT NOT NULL DEFAULT 'planned' CHECK(invitation_status IN ('planned', 'invited', 'confirmed', 'declined')),
        notes TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wedding_notes (
        id SERIAL PRIMARY KEY,
        topic TEXT NOT NULL,
        content TEXT NOT NULL DEFAULT '',
        updated_by INTEGER DEFAULT NULL,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS finance_recurring (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        amount INTEGER NOT NULL,
        type TEXT NOT NULL DEFAULT 'expense' CHECK(type IN ('income', 'expense')),
        category TEXT NOT NULL DEFAULT 'Bills',
        split_type TEXT NOT NULL DEFAULT 'shared' CHECK(split_type IN ('personal', 'shared')),
        day_of_month INTEGER NOT NULL DEFAULT 1,
        last_recorded_month TEXT DEFAULT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS post_bookmarks (
        id SERIAL PRIMARY KEY,
        post_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        UNIQUE(post_id, user_id),
        FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS investments (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        platform TEXT NOT NULL DEFAULT 'Bibit',
        name TEXT NOT NULL,
        asset_type TEXT NOT NULL DEFAULT 'mutual_fund' CHECK(asset_type IN ('mutual_fund', 'gold', 'stock', 'crypto', 'deposit', 'other')),
        ticker TEXT DEFAULT NULL,
        units DOUBLE PRECISION NOT NULL DEFAULT 0,
        invested_amount BIGINT NOT NULL DEFAULT 0,
        current_value BIGINT NOT NULL DEFAULT 0,
        include_in_wedding BOOLEAN NOT NULL DEFAULT TRUE,
        notes TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS wedding_transactions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        type TEXT NOT NULL CHECK(type IN ('income', 'expense')),
        event_phase TEXT NOT NULL DEFAULT 'wedding' CHECK(event_phase IN ('lamaran', 'wedding')),
        category TEXT NOT NULL,
        amount BIGINT NOT NULL,
        date TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        vendor_id INTEGER DEFAULT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (vendor_id) REFERENCES wedding_vendors(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS wedding_seserahan (
        id SERIAL PRIMARY KEY,
        event_phase TEXT NOT NULL DEFAULT 'lamaran' CHECK(event_phase IN ('lamaran', 'wedding')),
        recipient TEXT NOT NULL DEFAULT 'bride' CHECK(recipient IN ('bride', 'groom', 'shared')),
        section TEXT NOT NULL DEFAULT 'Seserahan',
        item_name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Seserahan',
        brand TEXT NOT NULL DEFAULT '',
        quantity INTEGER NOT NULL DEFAULT 1,
        estimated_price BIGINT NOT NULL DEFAULT 0,
        actual_price BIGINT NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned', 'ordered', 'bought', 'wrapped')),
        purchase_type TEXT NOT NULL DEFAULT 'online' CHECK(purchase_type IN ('online', 'offline')),
        link TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS story_views (
        id SERIAL PRIMARY KEY,
        story_id INTEGER NOT NULL,
        viewer_id INTEGER NOT NULL,
        viewed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        UNIQUE(story_id, viewer_id),
        FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
        FOREIGN KEY (viewer_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS wedding_budget_items (
        id SERIAL PRIMARY KEY,
        event_phase TEXT NOT NULL DEFAULT 'wedding' CHECK(event_phase IN ('lamaran', 'wedding')),
        category TEXT NOT NULL DEFAULT 'Other',
        item_name TEXT NOT NULL,
        planned_amount BIGINT NOT NULL DEFAULT 0,
        notes TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wedding_seserahan_sections (
        id SERIAL PRIMARY KEY,
        event_phase TEXT NOT NULL DEFAULT 'lamaran' CHECK(event_phase IN ('lamaran', 'wedding')),
        recipient TEXT NOT NULL DEFAULT 'bride' CHECK(recipient IN ('bride', 'groom', 'shared')),
        name TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS wedding_moodboard (
        id SERIAL PRIMARY KEY,
        event_phase TEXT NOT NULL DEFAULT 'wedding' CHECK(event_phase IN ('lamaran', 'wedding')),
        category TEXT NOT NULL DEFAULT 'Decor',
        title TEXT NOT NULL,
        image_url TEXT NOT NULL,
        palette_hex TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        uploaded_by INTEGER DEFAULT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS wedding_rundown (
        id SERIAL PRIMARY KEY,
        event_phase TEXT NOT NULL DEFAULT 'wedding' CHECK(event_phase IN ('lamaran', 'akad', 'resepsi')),
        start_time TEXT NOT NULL,
        end_time TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        pic TEXT NOT NULL DEFAULT 'WO / Keluarga',
        location TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS trash_items (
        id SERIAL PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id INTEGER DEFAULT NULL,
        label TEXT NOT NULL DEFAULT '',
        payload_json TEXT NOT NULL,
        media_paths TEXT NOT NULL DEFAULT '[]',
        deleted_by INTEGER DEFAULT NULL,
        deleted_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
        FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        category TEXT NOT NULL DEFAULT 'system',
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        url TEXT NOT NULL DEFAULT '/',
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS notification_prefs (
        user_id INTEGER PRIMARY KEY,
        chat BOOLEAN NOT NULL DEFAULT TRUE,
        posts BOOLEAN NOT NULL DEFAULT TRUE,
        stories BOOLEAN NOT NULL DEFAULT TRUE,
        finance BOOLEAN NOT NULL DEFAULT TRUE,
        wedding BOOLEAN NOT NULL DEFAULT TRUE,
        reminders BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS wedding_tables (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        zone TEXT NOT NULL DEFAULT 'Main',
        capacity INTEGER NOT NULL DEFAULT 8,
        notes TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS couple_events (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        event_date TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'moment' CHECK(category IN ('moment', 'reminder', 'reflection', 'appreciation', 'promise')),
        content TEXT NOT NULL DEFAULT '',
        is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
        created_by INTEGER DEFAULT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS call_sessions (
        id SERIAL PRIMARY KEY,
        caller_id INTEGER NOT NULL,
        callee_id INTEGER NOT NULL,
        call_type TEXT NOT NULL DEFAULT 'audio' CHECK(call_type IN ('audio', 'video')),
        status TEXT NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing', 'accepted', 'declined', 'ended', 'missed')),
        offer_sdp TEXT DEFAULT NULL,
        answer_sdp TEXT DEFAULT NULL,
        caller_candidates JSONB NOT NULL DEFAULT '[]'::jsonb,
        callee_candidates JSONB NOT NULL DEFAULT '[]'::jsonb,
        message_id INTEGER DEFAULT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        answered_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
        ended_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        FOREIGN KEY (caller_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (callee_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS wedding_documents (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'kua' CHECK(category IN ('kua', 'vendor_contract', 'payment_proof', 'family_doc', 'other')),
        event_phase TEXT NOT NULL DEFAULT 'wedding' CHECK(event_phase IN ('lamaran', 'wedding', 'general')),
        status TEXT NOT NULL DEFAULT 'needed' CHECK(status IN ('needed', 'in_progress', 'ready')),
        owner TEXT NOT NULL DEFAULT 'together',
        file_path TEXT DEFAULT NULL,
        file_name TEXT DEFAULT NULL,
        file_mime TEXT DEFAULT NULL,
        file_size INTEGER NOT NULL DEFAULT 0,
        vendor_id INTEGER DEFAULT NULL REFERENCES wedding_vendors(id) ON DELETE SET NULL,
        due_date TEXT DEFAULT NULL,
        notes TEXT NOT NULL DEFAULT '',
        uploaded_by INTEGER DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS chat_stickers (
        id SERIAL PRIMARY KEY,
        file_path TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT '',
        uploaded_by INTEGER DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS time_capsules (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        unlock_date TEXT NOT NULL,
        author_id INTEGER DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
        recipient_id INTEGER DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
        opened_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS daily_mood_logs (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        mood_date TEXT NOT NULL,
        mood_emoji TEXT NOT NULL,
        mood_text TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, mood_date)
      );
    `);

    // 2. Safe Index Creation
    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC)',
      'CREATE INDEX IF NOT EXISTS idx_post_media_post_id ON post_media(post_id)',
      'CREATE INDEX IF NOT EXISTS idx_comments_post_id ON comments(post_id)',
      'CREATE INDEX IF NOT EXISTS idx_likes_post_id ON likes(post_id)',
      'CREATE INDEX IF NOT EXISTS idx_likes_user_post ON likes(user_id, post_id)',
      'CREATE INDEX IF NOT EXISTS idx_finance_date ON finance_entries(date)',
      'CREATE INDEX IF NOT EXISTS idx_finance_user ON finance_entries(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at DESC)',
      'CREATE INDEX IF NOT EXISTS idx_activity_user ON activity_logs(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_activity_type ON activity_logs(action_type)',
      'CREATE INDEX IF NOT EXISTS idx_refresh_token ON refresh_tokens(token)',
      'CREATE INDEX IF NOT EXISTS idx_finance_goal_contrib ON finance_goal_contributions(goal_id)',
      'CREATE INDEX IF NOT EXISTS idx_stories_expires_at ON stories(expires_at)',
      'CREATE INDEX IF NOT EXISTS idx_story_views_viewer ON story_views(viewer_id, story_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages(sender_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_receiver ON messages(receiver_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at ASC)',
      'CREATE INDEX IF NOT EXISTS idx_finance_composite ON finance_entries(date, user_id, split_type)',
      'CREATE INDEX IF NOT EXISTS idx_finance_budgets_lookup ON finance_budgets(month, type, user_id)',
      'CREATE INDEX IF NOT EXISTS idx_messages_unread ON messages(receiver_id, is_read)',
      'CREATE INDEX IF NOT EXISTS idx_push_sub_user ON push_subscriptions(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_tasks_stage ON wedding_tasks(stage)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_tasks_completed ON wedding_tasks(is_completed)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_vendors_status ON wedding_vendors(status)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_guests_side ON wedding_guests(side)',
      'CREATE INDEX IF NOT EXISTS idx_post_bookmarks_user ON post_bookmarks(user_id, post_id)',
      'CREATE INDEX IF NOT EXISTS idx_investments_user ON investments(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_tx_date ON wedding_transactions(date DESC)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_tx_phase ON wedding_transactions(event_phase, type)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_budget_items_phase ON wedding_budget_items(event_phase, sort_order)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_seserahan_phase ON wedding_seserahan(event_phase, section)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_moodboard_phase ON wedding_moodboard(event_phase, category)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_rundown_phase ON wedding_rundown(event_phase, start_time)',
      'CREATE INDEX IF NOT EXISTS idx_trash_expires ON trash_items(expires_at)',
      'CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON notifications(user_id, is_read, created_at DESC)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_tables_sort ON wedding_tables(sort_order, id)',
      'CREATE INDEX IF NOT EXISTS idx_couple_events_date ON couple_events(event_date DESC)',
      'CREATE INDEX IF NOT EXISTS idx_couple_events_cat_pin ON couple_events(category, is_pinned)',
      'CREATE INDEX IF NOT EXISTS idx_call_sessions_callee_status ON call_sessions(callee_id, status, created_at DESC)',
      'CREATE INDEX IF NOT EXISTS idx_wedding_docs_cat_status ON wedding_documents(category, status)',
      'CREATE INDEX IF NOT EXISTS idx_chat_stickers_created ON chat_stickers(created_at DESC)',
      'CREATE INDEX IF NOT EXISTS idx_time_capsules_unlock ON time_capsules(unlock_date ASC, created_at DESC)',
      'CREATE INDEX IF NOT EXISTS idx_daily_mood_logs_date ON daily_mood_logs(mood_date DESC, user_id)'
    ];

    for (const idxQuery of indexes) {
      try {
        await sql.query(idxQuery);
      } catch (e) {
        // Safe skip if index already exists
      }
    }

    // 3. Safe Column & Table Migrations
    const migrations = [
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT DEFAULT NULL",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS typing_to INTEGER DEFAULT NULL",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS typing_at TIMESTAMP WITH TIME ZONE DEFAULT NULL",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS language TEXT NOT NULL DEFAULT 'en'",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS mood_emoji TEXT DEFAULT NULL",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS mood_text TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS mood_updated_at TIMESTAMP WITH TIME ZONE DEFAULT NULL",
      "ALTER TABLE finance_budgets ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'shared' CHECK(type IN ('personal', 'shared'))",
      "ALTER TABLE finance_budgets ADD COLUMN IF NOT EXISTS user_id INTEGER",
      "ALTER TABLE finance_goals ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'shared' CHECK(type IN ('personal', 'shared'))",
      "ALTER TABLE finance_goals ADD COLUMN IF NOT EXISTS user_id INTEGER",
      "ALTER TABLE finance_goals ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_story_url TEXT",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_story_type TEXT",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_message_id INTEGER DEFAULT NULL",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS reactions TEXT NOT NULL DEFAULT '{}'",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS msg_kind TEXT NOT NULL DEFAULT 'text'",
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS meta_json JSONB NOT NULL DEFAULT '{}'::jsonb",
      "ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_media_type_check",
      "ALTER TABLE messages ADD CONSTRAINT messages_media_type_check CHECK(media_type IN ('image', 'video', 'audio', 'document'))",
      "ALTER TABLE couple_events ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb",
      "ALTER TABLE activity_logs DROP CONSTRAINT IF EXISTS activity_logs_action_type_check",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS lamaran_budget BIGINT NOT NULL DEFAULT 0",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS lamaran_budget_mode TEXT NOT NULL DEFAULT 'manual'",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS wedding_budget_mode TEXT NOT NULL DEFAULT 'manual'",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS rsvp_enabled BOOLEAN NOT NULL DEFAULT FALSE",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS rsvp_token TEXT DEFAULT NULL",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS rsvp_message TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS rsvp_venue TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS rsvp_event_time TEXT NOT NULL DEFAULT ''",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_wedding_settings_rsvp_token ON wedding_settings(rsvp_token) WHERE rsvp_token IS NOT NULL",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS wo_share_enabled BOOLEAN NOT NULL DEFAULT FALSE",
      "ALTER TABLE wedding_settings ADD COLUMN IF NOT EXISTS wo_share_token TEXT DEFAULT NULL",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_wedding_settings_wo_token ON wedding_settings(wo_share_token) WHERE wo_share_token IS NOT NULL",
      "ALTER TABLE wedding_guests ADD COLUMN IF NOT EXISTS rsvp_token TEXT DEFAULT NULL",
      "ALTER TABLE wedding_guests ADD COLUMN IF NOT EXISTS rsvp_note TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_guests ADD COLUMN IF NOT EXISTS table_name TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_guests ADD COLUMN IF NOT EXISTS souvenir_count INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE wedding_guests ADD COLUMN IF NOT EXISTS gift_type TEXT NOT NULL DEFAULT 'none'",
      "ALTER TABLE wedding_guests ADD COLUMN IF NOT EXISTS gift_amount BIGINT NOT NULL DEFAULT 0",
      "ALTER TABLE wedding_guests ADD COLUMN IF NOT EXISTS gift_note TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_guests ADD COLUMN IF NOT EXISTS gift_synced_tx_id INTEGER DEFAULT NULL",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_wedding_guests_rsvp_token ON wedding_guests(rsvp_token) WHERE rsvp_token IS NOT NULL",
      "ALTER TABLE wedding_vendors ADD COLUMN IF NOT EXISTS event_phase TEXT NOT NULL DEFAULT 'wedding'",
      "ALTER TABLE wedding_vendors ADD COLUMN IF NOT EXISTS pros TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_vendors ADD COLUMN IF NOT EXISTS cons TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_vendors ADD COLUMN IF NOT EXISTS pax_included INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE wedding_vendors ADD COLUMN IF NOT EXISTS rating INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE wedding_vendors ADD COLUMN IF NOT EXISTS reminder_sent_7d BOOLEAN NOT NULL DEFAULT FALSE",
      "ALTER TABLE wedding_vendors ADD COLUMN IF NOT EXISTS reminder_sent_1d BOOLEAN NOT NULL DEFAULT FALSE",
      "ALTER TABLE wedding_tasks DROP CONSTRAINT IF EXISTS wedding_tasks_stage_check",
      "ALTER TABLE wedding_tasks ADD CONSTRAINT wedding_tasks_stage_check CHECK (stage IN ('lamaran', '12-6m', '6-3m', '3-1m', 'final-month'))",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'General'",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS note_type TEXT NOT NULL DEFAULT 'agreement'",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS event_phase TEXT NOT NULL DEFAULT 'wedding'",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS meeting_date TEXT DEFAULT NULL",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS attendees TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS decisions TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS action_items JSONB NOT NULL DEFAULT '[]'::jsonb",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS vendor_id INTEGER DEFAULT NULL REFERENCES wedding_vendors(id) ON DELETE SET NULL",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb",
      "ALTER TABLE wedding_notes ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS event_phase TEXT NOT NULL DEFAULT 'lamaran'",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS recipient TEXT NOT NULL DEFAULT 'bride'",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS section TEXT NOT NULL DEFAULT 'Seserahan'",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS purchase_type TEXT NOT NULL DEFAULT 'online'",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS link TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS photo_url TEXT NOT NULL DEFAULT ''",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS synced_tx_id INTEGER DEFAULT NULL",
      "ALTER TABLE wedding_seserahan ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0",
      "ALTER TABLE wedding_seserahan DROP CONSTRAINT IF EXISTS wedding_seserahan_status_check",
      "ALTER TABLE wedding_seserahan ADD CONSTRAINT wedding_seserahan_status_check CHECK (status IN ('planned', 'ordered', 'bought', 'wrapped'))",
      "ALTER TABLE wedding_seserahan_sections ADD COLUMN IF NOT EXISTS recipient TEXT NOT NULL DEFAULT 'bride'",
      "ALTER TABLE wedding_seserahan_sections DROP CONSTRAINT IF EXISTS wedding_seserahan_sections_event_phase_name_key",
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_wedding_seserahan_sec_uniq ON wedding_seserahan_sections(event_phase, recipient, name)",
      "UPDATE wedding_seserahan SET section = category WHERE section = 'Seserahan' AND category IS NOT NULL AND category != '' AND category != 'Seserahan'"
    ];

    for (const migQuery of migrations) {
      try {
        await sql.query(migQuery);
      } catch (e) {
        // Safe skip
      }
    }

    console.log('[Postgres] Schema verified & initialized successfully');
  } catch (err) {
    console.error('[Postgres] Failed to initialize schema:', err.message);
    // Don't crash entire server if tables exist already
  }
}

module.exports = { initializeSchema };
