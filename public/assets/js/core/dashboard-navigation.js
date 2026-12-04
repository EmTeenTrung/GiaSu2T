let started = false;
let loading = false;
let pageLifetime = new AbortController();
let pageVersion = 0;

export function dashboardPageSignal() {
  return pageLifetime.signal;
}

async function openTab(url, addHistory) {
  loading = true;
  const main = document.getElementById('pageContent');
  main.setAttribute('aria-busy', 'true');

  try {
    const response = await fetch(url);
    if (!response.ok || response.redirected) throw new Error('Không tải được trang');
    const page = new DOMParser().parseFromString(await response.text(), 'text/html');
    const nextMain = page.getElementById('pageContent');
    const scriptPath = page.querySelector('script[type="module"][src]')?.getAttribute('src');
    if (!nextMain || !scriptPath) throw new Error('Trang không hỗ trợ chuyển tab');

    const scriptUrl = new URL(scriptPath, url);
    if (scriptUrl.origin !== location.origin || !scriptUrl.pathname.includes('/assets/js/pages/')) {
      throw new Error('Module trang không hợp lệ');
    }

    // Trang mới dùng khung hiện tại. Chỉ thay nội dung và các hộp thoại của trang.
    pageLifetime.abort();
    pageLifetime = new AbortController();
    document.querySelectorAll('body > .modal').forEach(modal => {
      window.bootstrap?.Modal.getInstance(modal)?.dispose();
      modal.remove();
    });
    if (addHistory) {
      history.replaceState({ ...history.state, dashboardScroll: window.scrollY }, '');
      history.pushState({ dashboardTab: true }, '', url);
    }
    const scrollTop = addHistory ? 0 : history.state?.dashboardScroll ?? 0;
    main.replaceWith(nextMain);
    document.body.append(...page.querySelectorAll('body > .modal'));
    document.title = page.title;
    window.scrollTo({ top: scrollTop, behavior: 'instant' });

    // Chạy lại mã khởi tạo màn hình khi người dùng quay lại cùng một tab.
    scriptUrl.searchParams.set('dashboardVisit', String(++pageVersion));
    await import(scriptUrl.href);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      nextMain.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
    }
  } catch {
    // Liên kết HTML vẫn mở được theo cách thông thường nếu tải từng phần thất bại.
    if (location.href === url.href) location.reload();
    else location.assign(url.href);
  } finally {
    main.removeAttribute('aria-busy');
    loading = false;
  }
}

export function initDashboardNavigation() {
  if (started || !document.getElementById('pageContent')) return;
  started = true;
  history.replaceState({ ...history.state, dashboardTab: true }, '');
  history.scrollRestoration = 'manual';

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a.gs-sidebar-link, a[data-dashboard-tab]');
    if (!link || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !/\/pages\/(admin|parent|tutor|shared)\/[\w-]+\.html$/.test(url.pathname)) return;
    event.preventDefault();
    if (loading || url.href === location.href) return;
    document.getElementById('dashboardSidebar')?.classList.remove('show');
    document.getElementById('sidebarBackdrop')?.classList.remove('show');
    void openTab(url, true);
  });

  window.addEventListener('popstate', event => {
    if (!event.state?.dashboardTab || loading || document.querySelector('.modal.show')) {
      location.reload();
      return;
    }
    void openTab(new URL(location.href), false);
  });
}
