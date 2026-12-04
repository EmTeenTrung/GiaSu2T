import { escapeHtml, formatDateTime } from '../core/formatters.js';
import { setButtonLoading, showToast } from '../core/ui.js';
import { isValidGrade, isValidPhone, validateRequired } from '../core/validators.js';
import {
  getOrCreateChatSession,
  sendChatMessage,
  submitChatbotLead
} from '../services/shared.service.js';

const QUICK_PROMPTS = [
  'Học phí gia sư bao nhiêu?',
  'Trung tâm dạy những môn nào?',
  'Quy trình tìm gia sư ra sao?'
];

function formatMessageText(text) {
  return escapeHtml(text || '').replace(/\n/g, '<br>');
}

export function initChatbotWidget({ role = 'guest' } = {}) {
  if (document.getElementById('giasu2tChatbotRoot')) return;

  const wrapper = document.createElement('div');
  wrapper.id = 'giasu2tChatbotRoot';
  wrapper.className = 'chatbot-root';

  wrapper.innerHTML = `
    <div class="chatbot-panel card shadow-lg d-none" id="chatbotPanel" role="dialog" aria-label="Trợ lý AI GiaSu2T">
      <div class="card-header bg-primary text-white d-flex align-items-center justify-content-between py-2 px-3">
        <div>
          <div class="fw-semibold small">
            <i class="fa-solid fa-robot me-1"></i>Trợ lý AI GiaSu2T
          </div>
          <div class="chatbot-subtitle">
            Hỗ trợ ${role === 'parent' ? 'Phụ huynh' : 'Khách'}
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-outline-light border-0" id="chatbotCloseBtn" aria-label="Đóng chat">
          <i class="fa-solid fa-xmark"></i>
        </button>
      </div>

      <div class="card-body p-2 d-flex flex-column chatbot-body">
        <div class="chatbot-messages flex-grow-1 overflow-auto p-2" id="chatbotMessages">
          <div class="text-center text-muted small py-4">Bấm mở để kết nối Trợ lý AI...</div>
        </div>

        <div class="chatbot-quick-prompts d-flex flex-wrap gap-1 px-1 pt-2 border-top" id="chatbotQuickPrompts">
          ${QUICK_PROMPTS.map(
            (q) =>
              `<button type="button" class="btn btn-outline-secondary btn-sm chatbot-chip" data-prompt="${escapeHtml(q)}">${escapeHtml(q)}</button>`
          ).join('')}
          <button type="button" class="btn btn-outline-primary btn-sm chatbot-chip" id="chatbotToggleLeadBtn">
            <i class="fa-solid fa-phone-volume me-1"></i>Để lại SĐT tư vấn
          </button>
        </div>

        <form class="border rounded p-2 mt-2 bg-light d-none" id="chatbotLeadForm" novalidate>
          <div class="d-flex justify-content-between align-items-center mb-2">
            <strong class="small text-primary">Nhờ trung tâm gọi lại tư vấn</strong>
            <button type="button" class="btn-close btn-sm" id="chatbotCloseLeadBtn" aria-label="Đóng form tư vấn"></button>
          </div>
          <div class="row g-2">
            <div class="col-6">
              <input type="text" class="form-control form-control-sm" id="leadParentName" placeholder="Tên phụ huynh *" required>
            </div>
            <div class="col-6">
              <input type="tel" class="form-control form-control-sm" id="leadPhone" placeholder="Số điện thoại *" required>
            </div>
            <div class="col-6">
              <input type="number" class="form-control form-control-sm" id="leadGrade" min="1" max="12" placeholder="Lớp (1-12)">
            </div>
            <div class="col-6">
              <select class="form-select form-select-sm" id="leadMode">
                <option value="home">Học tại nhà</option>
                <option value="online">Học Online</option>
              </select>
            </div>
            <div class="col-12">
              <input type="text" class="form-control form-control-sm" id="leadNote" placeholder="Môn cần học / ghi chú ngắn">
            </div>
            <div class="col-12 d-grid">
              <button type="submit" class="btn btn-primary btn-sm" id="chatbotLeadSubmitBtn">Gửi yêu cầu tư vấn</button>
            </div>
          </div>
        </form>
      </div>

      <form class="card-footer bg-white p-2" id="chatbotInputForm" novalidate>
        <div class="input-group input-group-sm">
          <input
            type="text"
            class="form-control"
            id="chatbotInput"
            maxlength="500"
            placeholder="Nhập câu hỏi (tối đa 500 ký tự)..."
            autocomplete="off"
          >
          <button type="submit" class="btn btn-primary" id="chatbotSendBtn" aria-label="Gửi tin nhắn">
            <i class="fa-solid fa-paper-plane"></i>
          </button>
        </div>
        <div class="d-flex justify-content-between mt-1">
          <small class="text-muted chatbot-note">Không phải chat trực tiếp với gia sư</small>
          <small class="text-muted" id="chatbotCharCount">0/500</small>
        </div>
      </form>
    </div>

    <button type="button" class="btn btn-primary rounded-pill shadow chatbot-launcher" id="chatbotToggleBtn">
      <i class="fa-solid fa-comments me-2"></i>Hỏi đáp AI
    </button>
  `;

  document.body.appendChild(wrapper);

  const panelEl = wrapper.querySelector('#chatbotPanel');
  const toggleBtn = wrapper.querySelector('#chatbotToggleBtn');
  const closeBtn = wrapper.querySelector('#chatbotCloseBtn');
  const messagesEl = wrapper.querySelector('#chatbotMessages');
  const inputForm = wrapper.querySelector('#chatbotInputForm');
  const inputEl = wrapper.querySelector('#chatbotInput');
  const sendBtn = wrapper.querySelector('#chatbotSendBtn');
  const charCountEl = wrapper.querySelector('#chatbotCharCount');
  const quickPromptsEl = wrapper.querySelector('#chatbotQuickPrompts');

  const leadForm = wrapper.querySelector('#chatbotLeadForm');
  const toggleLeadBtn = wrapper.querySelector('#chatbotToggleLeadBtn');
  const closeLeadBtn = wrapper.querySelector('#chatbotCloseLeadBtn');
  const leadSubmitBtn = wrapper.querySelector('#chatbotLeadSubmitBtn');

  let sessionLoaded = false;
  let sending = false;
  let renderedMessages = [];

  function renderMessages(list) {
    renderedMessages = list || [];
    if (renderedMessages.length === 0) {
      messagesEl.innerHTML = '<div class="text-center text-muted small py-3">Chưa có tin nhắn.</div>';
      return;
    }

    messagesEl.innerHTML = renderedMessages
      .map((msg) => {
        const isUser = msg.sender === 'user';
        return `
          <div class="d-flex flex-column mb-2 ${isUser ? 'align-items-end' : 'align-items-start'}">
            <div class="${isUser ? 'chatbot-bubble-user' : 'chatbot-bubble-bot'}">
              ${msg.ai_mode === 'mock' && !msg.content.startsWith('[Mô phỏng]') ? '<small>Mô phỏng · </small>' : ''}${formatMessageText(msg.content)}
            </div>
            <small class="text-muted chatbot-msg-time">${escapeHtml(formatDateTime(msg.created_at))}</small>
          </div>
        `;
      })
      .join('');

    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function ensureSessionLoaded() {
    if (sessionLoaded) return;
    messagesEl.innerHTML = '<div class="text-center text-muted small py-4">Đang kết nối trợ lý...</div>';
    try {
      const { messages } = await getOrCreateChatSession();
      sessionLoaded = true;
      renderMessages(messages);
    } catch (err) {
      messagesEl.innerHTML = `<div class="text-center text-danger small py-3">${escapeHtml(err.message || 'Không khởi tạo được phiên chat.')}</div>`;
    }
  }

  async function submitMessageText(rawText) {
    const clean = String(rawText || '').trim();
    if (!clean || sending) return;
    if (clean.length > 500) {
      showToast('Tin nhắn tối đa 500 ký tự.', 'warning');
      return;
    }

    sending = true;
    setButtonLoading(sendBtn, true, '');

    try {
      await ensureSessionLoaded();
      if (!sessionLoaded) return;
      const { userMessage, botMessage } = await sendChatMessage(clean);
      inputEl.value = '';
      charCountEl.textContent = '0/500';
      renderMessages([...renderedMessages, userMessage, botMessage]);
    } catch (err) {
      showToast(err.message || 'Không gửi được tin nhắn.', 'danger');
    } finally {
      sending = false;
      setButtonLoading(sendBtn, false);
      inputEl.focus();
    }
  }

  toggleBtn.addEventListener('click', async () => {
    const isHidden = panelEl.classList.contains('d-none');
    panelEl.classList.toggle('d-none');
    if (isHidden) {
      await ensureSessionLoaded();
      inputEl.focus();
    }
  });

  closeBtn.addEventListener('click', () => {
    panelEl.classList.add('d-none');
  });

  inputEl.addEventListener('input', () => {
    charCountEl.textContent = `${inputEl.value.length}/500`;
  });

  inputForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await submitMessageText(inputEl.value);
  });

  quickPromptsEl.addEventListener('click', async (event) => {
    const chip = event.target.closest('button[data-prompt]');
    if (!chip) return;
    const prompt = chip.getAttribute('data-prompt');
    await submitMessageText(prompt);
  });

  toggleLeadBtn.addEventListener('click', () => {
    leadForm.classList.toggle('d-none');
  });

  closeLeadBtn.addEventListener('click', () => {
    leadForm.classList.add('d-none');
  });

  leadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const parent_name = wrapper.querySelector('#leadParentName').value.trim();
    const phone = wrapper.querySelector('#leadPhone').value.trim();
    const gradeVal = wrapper.querySelector('#leadGrade').value.trim();
    const mode = wrapper.querySelector('#leadMode').value;
    const note = wrapper.querySelector('#leadNote').value.trim();

    if (!validateRequired(parent_name)) {
      showToast('Vui lòng nhập tên phụ huynh.', 'warning');
      return;
    }
    if (!isValidPhone(phone)) {
      showToast('Số điện thoại không đúng định dạng VN.', 'warning');
      return;
    }
    if (gradeVal && !isValidGrade(Number(gradeVal))) {
      showToast('Lớp học phải từ 1 đến 12.', 'warning');
      return;
    }

    setButtonLoading(leadSubmitBtn, true, 'Đang gửi...');
    try {
      await submitChatbotLead({ parent_name, phone, grade: gradeVal, mode, note });
      showToast('Đã gửi thông tin! Tư vấn viên GiaSu2T sẽ liên hệ sớm.', 'success');
      leadForm.reset();
      leadForm.classList.add('d-none');
    } catch (err) {
      showToast(err.message || 'Gửi thông tin thất bại.', 'danger');
    } finally {
      setButtonLoading(leadSubmitBtn, false);
    }
  });
}
