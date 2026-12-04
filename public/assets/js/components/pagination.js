/**
 * Component phân trang dùng chung cho danh sách Public & Dashboard
 */
export function renderPagination({
  container,
  currentPage = 1,
  totalItems = 0,
  pageSize = 6,
  onPageChange
}) {
  if (!container) return;

  const safeTotal = Math.max(0, Number(totalItems) || 0);
  const safeSize = Math.max(1, Number(pageSize) || 6);
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const activePage = Math.min(Math.max(1, Number(currentPage) || 1), totalPages);

  if (safeTotal === 0 || totalPages <= 1) {
    container.innerHTML = '';
    return;
  }

  const startItem = (activePage - 1) * safeSize + 1;
  const endItem = Math.min(activePage * safeSize, safeTotal);

  const pages = buildPageList(activePage, totalPages);

  const pageButtonsHtml = pages
    .map((item) => {
      if (item === '...') {
        return '<li class="page-item disabled"><span class="page-link">...</span></li>';
      }
      const isActive = item === activePage;
      return `
        <li class="page-item ${isActive ? 'active' : ''}">
          <button type="button" class="page-link" data-page="${item}" ${isActive ? 'aria-current="page"' : ''}>
            ${item}
          </button>
        </li>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-3">
      <small class="text-muted">
        Hiển thị <strong>${startItem}–${endItem}</strong> trên tổng <strong>${safeTotal}</strong> mục
      </small>
      <nav aria-label="Phân trang danh sách">
        <ul class="pagination pagination-sm mb-0">
          <li class="page-item ${activePage === 1 ? 'disabled' : ''}">
            <button type="button" class="page-link" data-page="${activePage - 1}" ${activePage === 1 ? 'disabled' : ''}>
              <i class="fa-solid fa-chevron-left"></i>
            </button>
          </li>
          ${pageButtonsHtml}
          <li class="page-item ${activePage === totalPages ? 'disabled' : ''}">
            <button type="button" class="page-link" data-page="${activePage + 1}" ${activePage === totalPages ? 'disabled' : ''}>
              <i class="fa-solid fa-chevron-right"></i>
            </button>
          </li>
        </ul>
      </nav>
    </div>
  `;

  container.onclick = (event) => {
    const btn = event.target.closest('button[data-page]');
    if (!btn || btn.disabled) return;
    const nextPage = Number(btn.getAttribute('data-page'));
    if (!Number.isFinite(nextPage) || nextPage === activePage) return;
    if (typeof onPageChange === 'function') {
      onPageChange(nextPage);
    }
  };
}

function buildPageList(activePage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1);
  }

  const pages = [1];
  if (activePage > 3) pages.push('...');

  const start = Math.max(2, activePage - 1);
  const end = Math.min(totalPages - 1, activePage + 1);
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }

  if (activePage < totalPages - 2) pages.push('...');
  pages.push(totalPages);
  return pages;
}