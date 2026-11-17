import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CONFIG_PATH = path.resolve(__dirname, '../config/google-oauth.json');

function loadOAuthConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    throw new Error('Chưa tìm thấy file cấu hình web/config/google-oauth.json');
  }
  const raw = fs.readFileSync(CONFIG_PATH, 'utf8');
  const data = JSON.parse(raw);
  return data.web || data;
}

export function createGoogleClassroomService(db) {
  let config = null;
  try {
    config = loadOAuthConfig();
  } catch (err) {
    console.warn('[GoogleClassroom] Chú ý:', err.message);
  }

  function getClient() {
    if (!config) config = loadOAuthConfig();
    return config;
  }

  function getAuthUrl(state = '', redirectUri = '', scopes = null) {
    const c = getClient();
    const uri = redirectUri || c.redirect_uris[0];
    const s = scopes || c.scopes || [];
    const params = new URLSearchParams({
      client_id: c.client_id,
      redirect_uri: uri,
      response_type: 'code',
      scope: s.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state: state || 'minijudge-classroom'
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async function exchangeCode(code, redirectUri = '') {
    const c = getClient();
    const uri = redirectUri || c.redirect_uris[0];
    const body = new URLSearchParams({
      code,
      client_id: c.client_id,
      client_secret: c.client_secret,
      redirect_uri: uri,
      grant_type: 'authorization_code'
    });

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error_description || data.error || 'Lỗi đổi mã OAuth sang token');
    }
    return data;
  }

  async function refreshAccessToken(refreshToken) {
    const c = getClient();
    const body = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: c.client_id,
      client_secret: c.client_secret,
      grant_type: 'refresh_token'
    });

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error_description || data.error || 'Lỗi refresh token');
    }
    return data;
  }

  async function getUserInfo(accessToken) {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) throw new Error('Không thể lấy thông tin người dùng Google');
    return res.json();
  }

  async function getValidToken(userId) {
    const row = db.prepare('SELECT * FROM google_tokens WHERE user_id = ?').get(userId);
    if (!row) return null;

    // Nếu còn hơn 2 phút thì dùng tiếp
    if (row.expires_at > Date.now() + 120_000) {
      return row.access_token;
    }

    if (!row.refresh_token) {
      throw new Error('Token đã hết hạn và không có refresh_token. Vui lòng kết nối lại Google Classroom.');
    }

    const refreshed = await refreshAccessToken(row.refresh_token);
    const newExpiresAt = Date.now() + (refreshed.expires_in * 1000);
    db.prepare(`
      UPDATE google_tokens 
      SET access_token = ?, expires_at = ?, updated_at = ?
      WHERE user_id = ?
    `).run(refreshed.access_token, newExpiresAt, Date.now(), userId);

    return refreshed.access_token;
  }

  async function listCourses(userId) {
    const token = await getValidToken(userId);
    if (!token) throw new Error('Tài khoản chưa kết nối Google Classroom');

    const res = await fetch('https://classroom.googleapis.com/v1/courses?teacherId=me&courseStates=ACTIVE', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Lỗi tải danh sách lớp học từ Google');
    return data.courses || [];
  }

  async function listStudents(userId, courseId) {
    const token = await getValidToken(userId);
    if (!token) throw new Error('Tài khoản chưa kết nối Google Classroom');

    const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}/students`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Lỗi tải danh sách sinh viên từ Google Classroom');
    return data.students || [];
  }

  async function listCourseWork(userId, courseId) {
    const token = await getValidToken(userId);
    if (!token) throw new Error('Tài khoản chưa kết nối Google Classroom');

    const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}/courseWork?courseWorkStates=PUBLISHED`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Lỗi tải bài tập từ Google Classroom');
    return data.courseWork || [];
  }

  async function getStudentSubmissions(userId, courseId, courseWorkId) {
    const token = await getValidToken(userId);
    if (!token) throw new Error('Tài khoản chưa kết nối Google Classroom');

    const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}/courseWork/${courseWorkId}/studentSubmissions`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Lỗi tải bài nộp sinh viên từ Classroom');
    return data.studentSubmissions || [];
  }

  async function turnInStudentSubmission(userId, courseId, courseWorkId, submissionId) {
    const token = await getValidToken(userId);
    if (!token) throw new Error('Tài khoản chưa kết nối Google Classroom');

    const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}/courseWork/${courseWorkId}/studentSubmissions/${submissionId}:turnIn`, {
      method: 'POST',
      headers: { 
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: '{}'
    });
    const data = await res.json();
    return data;
  }

  async function attachProofLink(userId, courseId, courseWorkId, submissionId, linkUrl) {
    const token = await getValidToken(userId);
    if (!token) throw new Error('Tài khoản chưa kết nối Google Classroom');

    const res = await fetch(`https://classroom.googleapis.com/v1/courses/${courseId}/courseWork/${courseWorkId}/studentSubmissions/${submissionId}:modifyAttachments`, {
      method: 'POST',
      headers: { 
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        addAttachments: [{ link: { url: linkUrl } }]
      })
    });
    return res.json();
  }

  return {
    getAuthUrl,
    exchangeCode,
    getUserInfo,
    getValidToken,
    listCourses,
    listStudents,
    listCourseWork,
    getStudentSubmissions,
    turnInStudentSubmission,
    attachProofLink
  };
}
