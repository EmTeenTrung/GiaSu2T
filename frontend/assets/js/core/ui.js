import { escapeHtml } from './formatters.js';

function ensureToastContainer() {
  let container = document.getElementById('gsToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'gsToastContainer';
    container.className = 'gs-toast-container';
    document.body.appendChild(container);
  }
  return container;
}

export function showToast(message, type = 'info') {
  const container = ensureToastContainer();
  const variantMap = {
    success: 'text-bg-success',
    error: 'text-bg-danger',
    warning: 'text-bg-warning',
    info: 'text-bg-primary',
  };

  const toastEl = document.createElement('div');
  toastEl.className = `toast align-items-center border-0 show ${variantMap[type] || variantMap.info}`;
  toastEl.setAttribute('role', 'alert');

  const wrap = document.createElement('div');
  wrap.className = 'd-flex';

  const body = document.createElement('div');
  body.className = 'toast-body';
  body.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-close btn-close-white me-2 m-auto';
  closeBtn.setAttribute('aria-label', 'Đóng');
  closeBtn.addEventListener('click', () => toastEl.remove());

  wrap.appendChild(body);
  wrap.appendChild(closeBtn);
  toastEl.appendChild(wrap);
  container.appendChild(toastEl);

  setTimeout(() => {
    toastEl.remove();
  }, 3500);
}

export function confirmAction({
  title = 'Xác nhận thao tác',
  message = 'Bạn có chắc chắn muốn thực hiện thao tác này?',
  confirmText = 'Xác nhận',
  confirmVariant = 'primary',
} = {}) {
  return new Promise((resolve) => {
    const modalId = 'gsConfirmModal';
    document.getElementById(modalId)?.remove();

    const wrapper = document.createElement('div');
    wrapper.innerHTML = `
      <div class="modal fade" id="${modalId}" tabindex="-1" aria-hidden="true">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content">
            <div class="modal-header">
              <h5 class="modal-title fw-semibold">${escapeHtml(title)}</h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Đóng"></button>
            </div>
            <div class="modal-body text-secondary">${escapeHtml(message)}</div>
            <div class="modal-footer">
              <button type="button" class="btn btn-outline-secondary" data-action="cancel">Hủy</button>
              <button type="button" class="btn btn-${escapeHtml(confirmVariant)}" data-action="confirm">${escapeHtml(confirmText)}</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const modalEl = wrapper.firstElementChild;
    document.body.appendChild(modalEl);

    const bsModal = new window.bootstrap.Modal(modalEl);
    let settled = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      bsModal.hide();
      resolve(result);
    };

    modalEl.querySelector('[data-action="cancel"]').addEventListener('click', () => finish(false));
    modalEl.querySelector('[data-action="confirm"]').addEventListener('click', () => finish(true));
    modalEl.addEventListener('hidden.bs.modal', () => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
      modalEl.remove();
    });

    bsModal.show();
  });
}

export function renderState(container, { type = 'loading', title = '', message = '', retryLabel = 'Thử lại', onRetry = null } = {}) {
  if (!container) return;

  if (type === 'loading') {
    container.innerHTML = `
      <div class="gs-state-box">
        <div class="spinner-border text-primary mb-3" role="status"></div>
        <div class="fw-semibold">${escapeHtml(title || 'Đang tải dữ liệu...')}</div>
        <div class="text-secondary small mt-1">${escapeHtml(message || 'Vui lòng chờ trong giây lát.')}</div>
      </div>
    `;
    return;
  }

  const iconMap = {
    empty: 'fa-regular fa-folder-open text-secondary',
    error: 'fa-solid fa-triangle-exclamation text-danger',
    forbidden: 'fa-solid fa-lock text-warning',
  };

  container.innerHTML = `
    <div class="gs-state-box">
      <i class="${iconMap[type] || iconMap.empty} fs-2 mb-3"></i>
      <h5 class="fw-semibold mb-1">${escapeHtml(title || 'Không có dữ liệu')}</h5>
      <p class="text-secondary mb-3">${escapeHtml(message || 'Hiện chưa có bản ghi nào phù hợp.')}</p>
      ${onRetry ? `<button type="button" class="btn btn-outline-primary btn-sm" data-gs-retry>${escapeHtml(retryLabel)}</button>` : ''}
    </div>
  `;

  if (onRetry) {
    container.querySelector('[data-gs-retry]')?.addEventListener('click', onRetry);
  }
}

export function bindSubmit(form, handler) {
  if (!form) return;
  let pending = false;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending) return;
    pending = true;
    form.setAttribute('aria-busy', 'true');
    const submitButtons = [...form.querySelectorAll('button[type="submit"]')].filter(button => !button.disabled);
    submitButtons.forEach(button => setButtonLoading(button, true));
    try {
      await handler(event);
    } catch (error) {
      showToast(error.message, 'error');
    } finally {
      pending = false;
      form.removeAttribute('aria-busy');
      submitButtons.forEach(button => setButtonLoading(button, false));
    }
  });
}

export async function runButtonAction(button, action) {
  if (button.disabled) return;
  setButtonLoading(button, true);
  try {
    return await action();
  } catch (error) {
    showToast(error.message, 'error');
  } finally {
    setButtonLoading(button, false);
  }
}

export function setButtonLoading(button, isLoading, loadingText = 'Đang xử lý...') {
  if (!button) return;
  if (isLoading) {
    // bindSubmit và form có thể cùng bật loading; chỉ giữ nhãn gốc một lần.
    if (!Object.hasOwn(button.dataset, 'originalHtml')) {
      button.dataset.originalHtml = button.innerHTML;
    }
    button.disabled = true;
    button.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status"></span>${escapeHtml(loadingText)}`;
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}
