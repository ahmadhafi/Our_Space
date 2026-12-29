import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Bookmark, Grid3X3, Globe, Check, Download, RefreshCw } from 'lucide-react';
import { apiGet, apiPut } from '../hooks/useApi';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../i18n';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { compressImage } from '../hooks/useImageCompress';
import { getMediaUrl } from '../utils/media';
import { useUi } from '../components/UiProvider';
import ThemePicker from '../components/ThemePicker';
import PostCard from '../components/PostCard';
import IosInstallPrompt from '../components/IosInstallPrompt';
import DataSafetyVault from '../components/DataSafetyVault';
import AppLockSettingsCard from '../components/AppLockSettingsCard';

export default function ProfilePage() {
  const { username: routeUsername } = useParams();
  const { user, updateUser, logout } = useAuth();
  const { lang, locale, setLanguage, t, tr } = useLanguage();
  const { toast, confirm, openLightbox } = useUi();
  const navigate = useNavigate();

  const handleLogout = async () => {
    const ok = await confirm({
      title: t('layout.logoutConfirmTitle'),
      message: t('layout.logoutConfirmMsg'),
      confirmText: t('common.logout'),
      danger: true
    });
    if (ok) {
      await logout();
      navigate('/login');
    }
  };

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Edit form state
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editLink, setEditLink] = useState('');
  const [editSplitRatio, setEditSplitRatio] = useState(50);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState(null);
  const fileInputRef = useRef(null);

  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  // Push Notifications, Android APK & iOS Modal
  const {
    isNativeAndroid,
    isSupported,
    isSubscribed,
    isDeviceRegisteredOnServer,
    deviceCount,
    subscribeUser,
    resyncDevice,
    unsubscribeUser,
    sendTestNotification,
    loading: pushLoading,
    error: pushError
  } = usePushNotifications();
  const [pushStatusMsg, setPushStatusMsg] = useState('');
  const [showIosModal, setShowIosModal] = useState(false);
  const [appVersionInfo, setAppVersionInfo] = useState(null);

  const [postsTab, setPostsTab] = useState('posts'); // 'posts' | 'saved'
  const [posts, setPosts] = useState([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);

  const targetUsername = routeUsername || user?.username;

  useEffect(() => {
    if (!targetUsername) return;
    setLoading(true);
    setEditing(false);
    setPostsTab('posts');
    apiGet(`/api/profile/${targetUsername}`)
      .then(data => {
        setProfile(data.profile);
        setEditDisplayName(data.profile.display_name || '');
        setEditUsername(data.profile.username);
        setEditEmail(data.profile.email || '');
        setEditBio(data.profile.bio || '');
        setEditLink(data.profile.link || '');
        setEditSplitRatio(data.profile.split_ratio_percent ?? 50);
      })
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  }, [targetUsername]);

  useEffect(() => {
    if (!targetUsername) return;
    setPostsLoading(true);
    setPage(1);
    const url = postsTab === 'saved'
      ? `/api/posts?bookmarked=true&page=1`
      : `/api/posts?username=${targetUsername}&page=1`;
    apiGet(url)
      .then(data => {
        setPosts(data.posts || []);
        setHasMore(Boolean(data.pagination?.hasMore));
      })
      .catch(err => console.error(err))
      .finally(() => setPostsLoading(false));
  }, [targetUsername, postsTab]);

  const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const uploadAvatarWithFallback = async (file) => {
    try {
      const formData = new FormData();
      formData.append('avatar', file, file.name || 'avatar.jpg');
      return await apiPut('/api/profile', formData);
    } catch (err) {
      // Fallback to base64 JSON payload if multipart/form-data was stripped by proxy/serverless
      const base64 = await fileToBase64(file);
      return await apiPut('/api/profile', { avatar_base64: base64 });
    }
  };

  const handleAvatarSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input value so selecting the same file again still triggers onChange
    if (e.target) {
      e.target.value = '';
    }

    setError('');
    setSuccess('');

    const compressed = await compressImage(file, 0.8, 1024);
    
    if (editing) {
      setAvatarFile(compressed);
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
      setAvatarPreview(URL.createObjectURL(compressed));
    } else {
      try {
        setSaving(true);
        const data = await uploadAvatarWithFallback(compressed);
        setProfile(data.profile);
        setSuccess(tr('Profile picture updated!', 'Foto profil diperbarui!'));
        updateUser({
          avatar: data.profile.avatar
        });
        setTimeout(() => setSuccess(''), 3000);
      } catch (err) {
        setError(err.message || tr('Failed to update profile picture', 'Gagal memperbarui foto profil'));
      } finally {
        setSaving(false);
      }
    }
  };

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    try {
      const url = postsTab === 'saved'
        ? `/api/posts?bookmarked=true&page=${nextPage}`
        : `/api/posts?username=${targetUsername}&page=${nextPage}`;
      const data = await apiGet(url);
      setPosts(prev => [...prev, ...(data.posts || [])]);
      setHasMore(Boolean(data.pagination?.hasMore));
      setPage(nextPage);
    } catch (err) {
      toast.error(tr('Failed to load more posts', 'Gagal memuat kiriman lainnya'));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    setSuccess('');

    try {
      const formData = new FormData();
      if (editDisplayName !== profile.display_name) {
        formData.append('display_name', editDisplayName);
      }
      if (editUsername !== profile.username) {
        formData.append('username', editUsername);
      }
      if (editEmail !== (profile.email || '')) {
        formData.append('email', editEmail);
      }
      if (editBio !== (profile.bio || '')) {
        formData.append('bio', editBio);
      }
      if (editLink !== (profile.link || '')) {
        formData.append('link', editLink);
      }
      if (Number(editSplitRatio) !== (profile.split_ratio_percent ?? 50)) {
        formData.append('split_ratio_percent', editSplitRatio);
      }
      if (avatarFile) {
        formData.append('avatar', avatarFile, avatarFile.name || 'avatar.jpg');
      }

      let data;
      try {
        data = await apiPut('/api/profile', formData);
      } catch (putErr) {
        if (avatarFile) {
          const payload = {};
          if (editDisplayName !== profile.display_name) payload.display_name = editDisplayName;
          if (editUsername !== profile.username) payload.username = editUsername;
          if (editEmail !== (profile.email || '')) payload.email = editEmail;
          if (editBio !== (profile.bio || '')) payload.bio = editBio;
          if (editLink !== (profile.link || '')) payload.link = editLink;
          if (Number(editSplitRatio) !== (profile.split_ratio_percent ?? 50)) payload.split_ratio_percent = editSplitRatio;
          payload.avatar_base64 = await fileToBase64(avatarFile);
          data = await apiPut('/api/profile', payload);
        } else {
          throw putErr;
        }
      }
      setProfile(data.profile);
      setEditing(false);
      setSuccess(tr('Profile updated!', 'Profil diperbarui!'));
      setAvatarFile(null);
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
      setAvatarPreview(null);

      // Update auth context and navigate if username changed
      updateUser({
        display_name: data.profile.display_name,
        username: data.profile.username,
        email: data.profile.email,
        avatar: data.profile.avatar
      });

      if (data.profile.username !== targetUsername) {
        navigate(`/profile/${data.profile.username}`, { replace: true });
      }

      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setEditing(false);
    setEditDisplayName(profile.display_name || '');
    setEditUsername(profile.username);
    setEditEmail(profile.email || '');
    setEditBio(profile.bio || '');
    setEditLink(profile.link || '');
    setEditSplitRatio(profile.split_ratio_percent ?? 50);
    setAvatarFile(null);
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarPreview(null);
    setError('');
  };

  const handlePasswordSave = async () => {
    if (!currentPassword || !newPassword) {
      setPasswordError(tr('Please fill in both fields', 'Mohon isi kedua kolom'));
      return;
    }
    setPasswordSaving(true);
    setPasswordError('');
    try {
      await apiPut('/api/auth/password', { currentPassword, newPassword });
      setSuccess(tr('Password updated successfully!', 'Kata sandi berhasil diperbarui!'));
      setChangingPassword(false);
      setCurrentPassword('');
      setNewPassword('');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setPasswordError(err.message);
    } finally {
      setPasswordSaving(false);
    }
  };

  const canChangeUsername = () => {
    if (!profile?.last_username_change) return true;
    const last = new Date(profile.last_username_change);
    const now = new Date();
    return (now - last) / (1000 * 60 * 60 * 24) >= 30;
  };

  const daysUntilUsernameChange = () => {
    if (!profile?.last_username_change) return 0;
    const last = new Date(profile.last_username_change);
    const now = new Date();
    const days = 30 - Math.floor((now - last) / (1000 * 60 * 60 * 24));
    return Math.max(0, days);
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="spinner !w-8 !h-8" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="bg-[#1A1A1A] rounded-[2rem] p-8 text-center mt-4">
        <p className="text-gray-500">{tr('User not found', 'Pengguna tidak ditemukan')}</p>
      </div>
    );
  }

  const isOwner = profile.is_owner;

  return (
    <div className="animate-fade-in space-y-4 px-4 mt-4">
      <h1 className="text-2xl font-bold text-white px-2 tracking-tight">
        {t('profile.title')}
      </h1>

      {/* Success message */}
      {success && (
        <div className="p-3 rounded-xl bg-green-500/10 border border-green-500/20 text-green-400 text-sm animate-fade-in">
          ✅ {success}
        </div>
      )}

      {/* Error message (outside editing mode, e.g. avatar upload error) */}
      {error && !editing && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm animate-fade-in">
          ⚠️ {error}
        </div>
      )}

      {/* Profile card */}
      <div className="bg-[#1A1A1A] rounded-[2rem] p-6 border border-white/5">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
          {/* Avatar */}
          <div className="relative group inline-block">
            {(avatarPreview || profile.avatar) ? (
              <img
                src={avatarPreview || getMediaUrl(profile.avatar)}
                alt=""
                className="w-24 h-24 rounded-full object-cover shadow-md border-4 cursor-pointer"
                style={{ borderColor: 'var(--color-accent)' }}
                onClick={() => openLightbox(avatarPreview || getMediaUrl(profile.avatar))}
                title={tr('View profile picture', 'Lihat foto profil')}
              />
            ) : (
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center text-[#09090b] text-3xl font-bold shadow-md"
                style={{ background: 'var(--color-accent)' }}
              >
                {profile.username?.charAt(0).toUpperCase()}
              </div>
            )}
            {isOwner && (
              <>
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleAvatarSelect} className="hidden" />
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-0 right-0 w-9 h-9 rounded-full border-2 border-[#09090b] flex items-center justify-center text-[#09090b] shadow-lg hover:scale-110 active:scale-95 transition-transform disabled:opacity-50"
                  style={{ background: 'var(--color-accent)' }}
                  title={tr('Change Profile Picture', 'Ganti Foto Profil')}
                >
                  {saving && !editing ? (
                    <span className="spinner !w-3.5 !h-3.5 !border-black/30 !border-t-black" />
                  ) : (
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0z" />
                    </svg>
                  )}
                </button>
              </>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 text-center sm:text-left">
            {editing ? (
              <div className="space-y-3 w-full">
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">{t('profile.displayName')}</label>
                  <input
                    type="text"
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    className="input-field"
                    maxLength={50}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">
                    {t('profile.username')}
                    {!canChangeUsername() && (
                      <span className="text-red-400 ml-1">
                        ({tr(`${daysUntilUsernameChange()} days until you can change`, `${daysUntilUsernameChange()} hari lagi untuk dapat diubah`)})
                      </span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="input-field"
                    maxLength={30}
                    disabled={!canChangeUsername()}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">
                    {t('profile.emailRecovery')}
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="input-field"
                    placeholder="yourname@email.com"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">{t('profile.bio')} ({editBio.length}/160)</label>
                  <textarea
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    className="input-field resize-none"
                    rows={3}
                    maxLength={160}
                    placeholder={tr('Tell your partner something sweet...', 'Tulis sesuatu yang manis untuk pasanganmu...')}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">{t('profile.link')}</label>
                  <input
                    type="url"
                    value={editLink}
                    onChange={(e) => setEditLink(e.target.value)}
                    className="input-field"
                    maxLength={255}
                    placeholder="https://yourwebsite.com"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-500 mb-1 block">
                    {t('profile.splitRatio')} ({editSplitRatio}%)
                  </label>
                  <p className="text-[10px] text-gray-500 mb-2">{t('profile.splitHint')}</p>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={editSplitRatio}
                    onChange={(e) => setEditSplitRatio(e.target.value)}
                    className="w-full h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer"
                    style={{ accentColor: 'var(--color-accent)' }}
                  />
                  <div className="flex justify-between text-[10px] text-gray-400 mt-1 font-bold">
                    <span>{t('profile.youPay', { pct: editSplitRatio })}</span>
                    <span>{t('profile.partnerPays', { pct: 100 - editSplitRatio })}</span>
                  </div>
                </div>

                {error && <p className="text-sm text-red-500">{error}</p>}

                <div className="flex gap-2 justify-center sm:justify-start">
                  <button onClick={handleSave} disabled={saving} className="btn-primary text-sm disabled:opacity-50">
                    {saving ? t('common.saving') : t('common.saveChanges')}
                  </button>
                  <button onClick={handleCancelEdit} className="btn-secondary text-sm">
                    {t('common.cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h2 className="text-2xl font-bold text-white">{profile.display_name || profile.username}</h2>
                <p className="text-sm font-medium mb-1" style={{ color: 'var(--color-accent)' }}>@{profile.username}</p>
                {profile.email ? (
                  <p className="text-xs text-gray-400 mb-3 flex items-center justify-center sm:justify-start gap-1.5">
                    <span>📧</span>
                    <span>{profile.email}</span>
                  </p>
                ) : isOwner ? (
                  <p className="text-xs text-amber-400/90 mb-3">
                    ⚠️ {t('profile.noEmailWarn')}
                  </p>
                ) : <div className="mb-2" />}
                {profile.bio && <p className="text-[15px] mb-2 text-gray-200">{profile.bio}</p>}
                {profile.link && (
                  <a href={profile.link} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-400 hover:underline mb-4 flex items-center gap-1">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                    </svg>
                    {profile.link.replace(/^https?:\/\//, '')}
                  </a>
                )}
                <p className="text-xs text-gray-500 mt-2">
                  {t('profile.joined')} {new Date(profile.join_date).toLocaleDateString(locale, { month: 'long', day: 'numeric', year: 'numeric' })}
                </p>
                {isOwner && (
                  <div className="flex gap-2 mt-4 flex-col sm:flex-row">
                    <button onClick={() => setEditing(true)} className="btn-secondary text-sm w-full sm:w-auto">
                      {t('profile.editProfile')}
                    </button>
                    <button onClick={() => setChangingPassword(!changingPassword)} className="btn-secondary text-sm w-full sm:w-auto">
                      {changingPassword ? t('profile.cancelPassword') : t('profile.changePassword')}
                    </button>
                    <button onClick={handleLogout} className="btn-secondary text-sm w-full sm:w-auto border-red-500/30 text-red-400 hover:bg-red-500/10 flex items-center justify-center gap-1.5">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
                      </svg>
                      {t('common.logout')}
                    </button>
                  </div>
                )}
                {isOwner && changingPassword && (
                  <div className="mt-4 space-y-3 bg-[#2A2A2A] p-4 rounded-xl border border-white/5 animate-fade-in">
                    <h3 className="font-bold text-white text-sm">{t('profile.changePassword')}</h3>
                    <div>
                      <label className="text-xs font-medium text-gray-500 mb-1 block">{t('profile.currentPassword')}</label>
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="input-field"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-gray-500 mb-1 block">{t('profile.newPassword')}</label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="input-field"
                        placeholder={tr('At least 6 characters', 'Minimal 6 karakter')}
                      />
                    </div>
                    {passwordError && <p className="text-sm text-red-500">{passwordError}</p>}
                    <button onClick={handlePasswordSave} disabled={passwordSaving} className="btn-primary text-sm w-full disabled:opacity-50">
                      {passwordSaving ? t('common.saving') : t('profile.updatePassword')}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Theme picker (owner only) */}
      {isOwner && editing && (
        <div className="bg-[#1A1A1A] rounded-[2rem] p-6 border border-white/5 animate-fade-in">
          <ThemePicker />
        </div>
      )}

      {/* View partner profile link */}
      {isOwner && (
        <PartnerLink currentUsername={user?.username} />
      )}

      {/* App Language Switcher (Owner Settings) */}
      {isOwner && (
        <div className="bg-[#181818] rounded-3xl p-5 border border-white/10 space-y-3.5 text-white shadow-lg">
          <div className="flex items-center justify-between pb-2 border-b border-white/5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
                <Globe className="w-4 h-4" style={{ color: 'var(--color-accent)' }} />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-white">{t('profile.languageTitle')}</h3>
                <p className="text-[11px] text-gray-400">{t('profile.languageDesc')}</p>
              </div>
            </div>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full font-semibold bg-white/10 text-zinc-200 uppercase">
              {lang}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {[
              { code: 'id', label: 'Bahasa Indonesia', sub: 'ID' },
              { code: 'en', label: 'English', sub: 'EN' }
            ].map((opt) => {
              const active = lang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={async () => {
                    if (lang === opt.code) return;
                    await setLanguage(opt.code);
                    toast.success(opt.code === 'id' ? 'Bahasa diubah ke Bahasa Indonesia' : 'Language switched to English');
                  }}
                  className={`p-3 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all active:scale-[0.98] ${
                    active
                      ? 'border-transparent text-[#0b0a0e] font-bold shadow-sm'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-200 font-medium'
                  }`}
                  style={active ? { background: 'var(--color-accent)' } : undefined}
                >
                  <div className="min-w-0">
                    <span className="text-xs sm:text-sm block truncate">{opt.label}</span>
                    <span className={`text-[10px] ${active ? 'text-black/70' : 'text-zinc-500'}`}>{opt.sub}</span>
                  </div>
                  {active && <Check className="w-4 h-4 shrink-0 stroke-[2.5]" />}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Optional Per-Device App Lock PIN (Owner Only) */}
      {isOwner && <AppLockSettingsCard />}

      {/* Push Notifications & App Installation Controls */}
      {isOwner && (
        <div className="bg-[#181818] rounded-3xl p-5 border border-white/10 space-y-3.5 text-white shadow-lg">
          <div className="flex items-center justify-between pb-2 border-b border-white/5 gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-lg">🔔</span>
              <div className="min-w-0">
                <h3 className="font-semibold text-sm text-white truncate">{t('profile.pushTitle')}</h3>
                <p className="text-[11px] text-gray-400">
                  {isNativeAndroid
                    ? tr('Native Android notifications active (no FCM required)', 'Notifikasi native Android aktif (bebas error FCM)')
                    : t('profile.pushDesc')}
                </p>
              </div>
            </div>
            <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium shrink-0 ${
              isSubscribed && isDeviceRegisteredOnServer
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : isSubscribed
                ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                : 'bg-white/10 text-gray-400'
            }`}>
              {isNativeAndroid && isSubscribed
                ? tr('Native Android', 'Native Android')
                : isSubscribed && isDeviceRegisteredOnServer
                ? tr(`Connected (${deviceCount} device${deviceCount === 1 ? '' : 's'})`, `Terhubung (${deviceCount} perangkat)`)
                : isSubscribed
                ? tr('Tap Re-sync', 'Ketuk Sinkron Ulang')
                : tr('Disabled', 'Nonaktif')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isSubscribed ? (
              <button
                type="button"
                onClick={async () => {
                  setPushStatusMsg('');
                  const ok = await subscribeUser();
                  if (ok) setPushStatusMsg(tr('Push notifications enabled successfully!', 'Notifikasi push berhasil diaktifkan!'));
                }}
                disabled={pushLoading || !isSupported}
                className="flex-1 min-w-[140px] px-4 py-2 rounded-xl bg-white text-black font-semibold text-xs hover:bg-gray-200 transition-colors disabled:opacity-50"
              >
                {pushLoading ? t('common.loading') : t('profile.enablePush')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    setPushStatusMsg(tr('Sending test notification...', 'Mengirim notifikasi percobaan...'));
                    const res = await sendTestNotification();
                    if (res?.message) {
                      setPushStatusMsg(res.message);
                    }
                  }}
                  disabled={pushLoading}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-xs transition-colors"
                >
                  {t('profile.sendTestPush')}
                </button>

                {!isNativeAndroid && (
                  <button
                    type="button"
                    onClick={async () => {
                      setPushStatusMsg(tr('Refreshing push keys for this phone...', 'Menyegarkan kunci notifikasi untuk perangkat ini...'));
                      const ok = await resyncDevice();
                      if (ok) setPushStatusMsg(tr('Device re-synced successfully!', 'Perangkat berhasil disinkronkan ulang!'));
                    }}
                    disabled={pushLoading}
                    className="px-3 py-2 rounded-xl bg-yellow-400/15 hover:bg-yellow-400/25 text-yellow-300 text-xs font-medium border border-yellow-400/20 transition-colors flex items-center gap-1"
                  >
                    <span>🔄 {t('profile.resyncDevice')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    await unsubscribeUser();
                    setPushStatusMsg(tr('Unsubscribed from notifications.', 'Berhenti berlangganan notifikasi.'));
                  }}
                  disabled={pushLoading}
                  className="px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-medium transition-colors"
                >
                  {t('profile.turnOff')}
                </button>
              </>
            )}

            {/* iOS Install Prompt Button */}
            {!isNativeAndroid && (
              <button
                type="button"
                onClick={() => setShowIosModal(true)}
                className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white text-xs font-medium transition-colors flex items-center gap-1.5 border border-white/5 shrink-0"
              >
                <span>📱 {tr('iOS Guide', 'iPhone / iPad')}</span>
              </button>
            )}
          </div>

          {pushStatusMsg && (
            <p className="text-xs text-emerald-400 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/20 animate-fade-in">
              {pushStatusMsg}
            </p>
          )}

          {pushError && (
            <p className="text-xs text-red-400 bg-red-500/10 p-2.5 rounded-xl border border-red-500/20 animate-fade-in">
              {pushError}
            </p>
          )}

          {/* Android Native APK Install / Auto-Update Strip */}
          <AndroidAppStrip isNativeAndroid={isNativeAndroid} appVersionInfo={appVersionInfo} setAppVersionInfo={setAppVersionInfo} />

          <PushPreferencesPanel />
        </div>
      )}

      {/* Security, Excel Reports & Fail-Safe Backup Vault (Own Profile Only) */}
      {isOwner && (
        <div className="mt-6">
          <DataSafetyVault />
        </div>
      )}

      {/* Forced iOS Install Guidance Modal */}
      <IosInstallPrompt forceOpen={showIosModal} onCloseModal={() => setShowIosModal(false)} />

      {/* User's Posts / Saved Memories */}
      <div className="mt-8 space-y-4">
        <div className="flex items-center justify-between gap-3 px-1">
          <h2 className="text-lg font-bold text-white">
            {postsTab === 'saved'
              ? t('profile.savedMemories')
              : t('profile.postsBy', { name: profile.display_name || profile.username })}
          </h2>

          {isOwner && (
            <div className="inline-flex rounded-2xl bg-[#131316] p-1 border border-white/10">
              <button
                type="button"
                onClick={() => setPostsTab('posts')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  postsTab === 'posts'
                    ? 'bg-white/15 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                {t('profile.posts')}
              </button>
              <button
                type="button"
                onClick={() => setPostsTab('saved')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  postsTab === 'saved'
                    ? 'bg-white/15 text-amber-300'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                {t('profile.saved')}
              </button>
            </div>
          )}
        </div>

        {postsLoading ? (
          <div className="flex justify-center py-10">
            <div className="spinner !w-6 !h-6" />
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-[#1A1A1A] rounded-[2rem] p-8 text-center text-zinc-500 border border-white/5">
            {postsTab === 'saved' ? t('profile.noSaved') : t('profile.noPosts')}
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map(post => (
              <PostCard
                key={post.id}
                post={post}
                onDelete={(id) => setPosts(prev => prev.filter(p => p.id !== id))}
                onUpdate={(updated) => setPosts(prev => prev.map(p => p.id === updated.id ? { ...p, ...updated } : p))}
                onBookmarkToggle={(id, isBookmarked) => {
                  if (postsTab === 'saved' && !isBookmarked) {
                    setPosts(prev => prev.filter(p => p.id !== id));
                  }
                }}
              />
            ))}
            {hasMore && (
              <button
                onClick={handleLoadMore}
                className="w-full py-4 rounded-full bg-[#2A2A2A] hover:bg-[#3A3A3A] transition-colors text-sm font-bold text-white mb-4"
              >
                {t('common.loadMore')}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PartnerLink({ currentUsername }) {
  const { t, tr } = useLanguage();
  const [partner, setPartner] = useState(null);
  const [showRecovery, setShowRecovery] = useState(false);
  const [partnerEmail, setPartnerEmail] = useState('');
  const [partnerNewPassword, setPartnerNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    apiGet('/api/profile')
      .then(data => {
        const p = data.users.find(u => u.username !== currentUsername);
        if (p) {
          setPartner(p);
          setPartnerEmail(p.email || '');
        }
      })
      .catch(() => {});
  }, [currentUsername]);

  if (!partner) return null;

  const handlePartnerRecovery = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const res = await apiPut('/api/auth/partner-recovery', {
        partnerUsername: partner.username,
        email: partnerEmail,
        newPassword: partnerNewPassword
      });
      setMsg(res.message || tr('Partner account updated!', 'Akun pasangan berhasil diperbarui!'));
      setPartnerNewPassword('');
      setPartner(prev => ({ ...prev, email: partnerEmail }));
    } catch (error) {
      setErr(error.message || tr('Failed to update partner account', 'Gagal memperbarui akun pasangan'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="app-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          to={`/profile/${partner.username}`}
          className="flex items-center gap-3 hover:opacity-80 transition-opacity flex-1 min-w-0"
        >
          {partner.avatar ? (
            <img src={getMediaUrl(partner.avatar)} alt="" className="w-12 h-12 rounded-full object-cover border-2 shrink-0" style={{ borderColor: 'var(--color-accent)' }} />
          ) : (
            <div className="w-12 h-12 rounded-full flex items-center justify-center text-[#09090b] font-bold shrink-0" style={{ background: 'var(--color-accent)' }}>
              {partner.username?.charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-bold text-zinc-100 truncate">{partner.display_name || partner.username}</p>
            <p className="text-xs font-medium" style={{ color: 'var(--color-accent)' }}>
              {tr("View partner's profile →", 'Lihat profil pasangan →')}
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => { setShowRecovery(!showRecovery); setMsg(''); setErr(''); }}
          className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 active:scale-95 text-gray-300 text-xs font-medium border border-white/10 transition-all"
        >
          {showRecovery ? t('common.close') : tr('🔑 Recover Partner Account', '🔑 Pemulihan Akun Pasangan')}
        </button>
      </div>

      {showRecovery && (
        <form onSubmit={handlePartnerRecovery} className="p-4 rounded-2xl bg-[#242424] border border-white/10 space-y-3 animate-fade-in">
          <div className="text-xs text-gray-300">
            <strong className="text-white">
              {tr(`Help Recover @${partner.username}'s Account`, `Bantu Pemulihan Akun @${partner.username}`)}
            </strong>
            <p className="text-[11px] text-gray-400 mt-0.5">
              {tr(
                'Set a recovery email or create a new password if your partner forgot theirs.',
                'Atur email pemulihan atau buat kata sandi baru jika pasangan Anda lupa kata sandi.'
              )}
            </p>
          </div>

          <div>
            <label className="text-[11px] font-medium text-gray-400 mb-1 block">
              {tr(`@${partner.username}'s Email`, `Email @${partner.username}`)}
            </label>
            <input
              type="email"
              value={partnerEmail}
              onChange={(e) => setPartnerEmail(e.target.value)}
              placeholder={tr('partner@email.com', 'email.pasangan@gmail.com')}
              className="input-field text-xs py-2"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-gray-400 mb-1 block">
              {tr(`New Password for @${partner.username} (optional)`, `Kata Sandi Baru untuk @${partner.username} (opsional)`)}
            </label>
            <input
              type="password"
              value={partnerNewPassword}
              onChange={(e) => setPartnerNewPassword(e.target.value)}
              placeholder={tr('Leave empty to keep current password (min. 6 chars)', 'Kosongkan jika tidak ingin ganti kata sandi (min. 6 karakter)')}
              className="input-field text-xs py-2"
            />
          </div>

          {msg && <p className="text-xs text-emerald-400">{msg}</p>}
          {err && <p className="text-xs text-red-400">{err}</p>}

          <button
            type="submit"
            disabled={saving}
            className="btn-primary text-xs py-2 px-4 w-full disabled:opacity-50"
          >
            {saving ? t('common.saving') : tr(`Save for @${partner.username}`, `Simpan untuk @${partner.username}`)}
          </button>
        </form>
      )}
    </div>
  );
}

function PushPreferencesPanel() {
  const { tr } = useLanguage();
  const [prefs, setPrefs] = useState(null);
  const [open, setOpen] = useState(false);
  const [savingKey, setSavingKey] = useState('');

  useEffect(() => {
    apiGet('/api/push/preferences')
      .then((d) => {
        if (d.preferences) setPrefs(d.preferences);
      })
      .catch(() => {});
  }, []);

  if (!prefs) return null;

  const items = [
    { key: 'chat', label: tr('Chat Messages', 'Pesan Chat') },
    { key: 'posts', label: tr('Posts & Comments', 'Postingan & Komentar') },
    { key: 'stories', label: tr('Stories', 'Cerita') },
    { key: 'finance', label: tr('Shared Finance', 'Keuangan Bersama') },
    { key: 'wedding', label: tr('Wedding & RSVP', 'Pernikahan & RSVP') },
    { key: 'reminders', label: tr('Payment Reminders', 'Pengingat Bayar') }
  ];

  const activeCount = items.filter((i) => Boolean(prefs[i.key])).length;

  const toggle = async (key) => {
    const nextVal = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: nextVal }));
    setSavingKey(key);
    try {
      const res = await apiPut('/api/push/preferences', { [key]: nextVal });
      if (res.preferences) setPrefs(res.preferences);
    } catch {
      setPrefs((p) => ({ ...p, [key]: !nextVal }));
    } finally {
      setSavingKey('');
    }
  };

  return (
    <div className="pt-2 border-t border-white/5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 py-1.5 text-left text-xs font-semibold text-gray-300 hover:text-white transition-colors"
      >
        <span>
          {tr('Notification Categories', 'Atur Kategori')}
          <span className="ml-1.5 text-[11px] font-normal text-gray-500">
            ({activeCount}/{items.length} {tr('on', 'aktif')})
          </span>
        </span>
        <span className={`text-gray-400 text-[10px] transition-transform ${open ? 'rotate-180' : ''}`}>▼</span>
      </button>

      {open && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-2">
          {items.map(({ key, label }) => {
            const enabled = Boolean(prefs[key]);
            return (
              <button
                key={key}
                type="button"
                disabled={savingKey === key}
                onClick={() => toggle(key)}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-xs transition-colors"
              >
                <span className="text-gray-200 truncate">{label}</span>
                <span
                  className={`w-9 h-5 rounded-full relative transition-colors shrink-0 ${
                    enabled ? 'bg-pink-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      enabled ? 'left-[18px]' : 'left-0.5'
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AndroidAppStrip({ isNativeAndroid, appVersionInfo, setAppVersionInfo }) {
  const { tr } = useLanguage();
  const [checking, setChecking] = useState(false);
  const [nativeVer, setNativeVer] = useState(null);

  useEffect(() => {
    apiGet('/api/app/version')
      .then((data) => setAppVersionInfo(data))
      .catch(() => {});

    if (isNativeAndroid && typeof window !== 'undefined' && window.OursAndroid?.getAppVersion) {
      try {
        const raw = window.OursAndroid.getAppVersion();
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed) setNativeVer(parsed);
      } catch {
        // ignore parse error
      }
    }
  }, [isNativeAndroid, setAppVersionInfo]);

  if (isNativeAndroid) {
    return (
      <div className="pt-2.5 border-t border-white/5 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-zinc-200">
            🤖 Ours Android {nativeVer?.versionName ? `v${nativeVer.versionName}` : ''}
          </p>
          <p className="text-[11px] text-zinc-500">
            {tr('Auto-updates directly from cPanel', 'Otomatis update langsung dari cPanel')}
          </p>
        </div>
        <button
          type="button"
          disabled={checking}
          onClick={() => {
            setChecking(true);
            try {
              window.OursAndroid?.checkForUpdate?.();
            } finally {
              setTimeout(() => setChecking(false), 1200);
            }
          }}
          className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-xs font-medium border border-white/10 flex items-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          <span>{tr('Check Update', 'Cek Update')}</span>
        </button>
      </div>
    );
  }

  if (!appVersionInfo?.apkAvailable) return null;

  const sizeMb = appVersionInfo.apkSizeBytes
    ? `${(appVersionInfo.apkSizeBytes / (1024 * 1024)).toFixed(1)} MB`
    : '';

  return (
    <div className="pt-2.5 border-t border-white/5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-zinc-200">
          🤖 {tr('Ours Android App (APK)', 'Aplikasi Android Ours (APK)')}
          {appVersionInfo.apkVersionName ? (
            <span className="ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-white/10 text-zinc-300">
              v{appVersionInfo.apkVersionName}{sizeMb ? ` · ${sizeMb}` : ''}
            </span>
          ) : null}
        </p>
        <p className="text-[11px] text-zinc-500">
          {tr('Auto-updates from cPanel & native notifications without FCM errors', 'Auto-update dari cPanel & notifikasi native bebas error push')}
        </p>
      </div>
      <a
        href={appVersionInfo.apkDownloadUrl || '/downloads/Ours-latest.apk'}
        download="Ours-latest.apk"
        className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#0b0a0e] flex items-center gap-1.5 transition-transform active:scale-95 shrink-0"
        style={{ background: 'var(--color-accent)' }}
      >
        <Download className="w-3.5 h-3.5" />
        <span>{tr('Download APK', 'Unduh APK')}</span>
      </a>
    </div>
  );
}

