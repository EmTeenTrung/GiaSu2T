const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const DESKTOP_QUERY = '(min-width: 992px)';

let revealObserver = null;

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.(REDUCED_MOTION_QUERY).matches;
}

function revealElement(el) {
  el.classList.add('is-revealed');
  revealObserver?.unobserve(el);
  el.addEventListener(
    'transitionend',
    () => {
      el.style.willChange = 'auto';
    },
    { once: true }
  );
}

function getRevealObserver() {
  if (revealObserver || typeof window === 'undefined' || !('IntersectionObserver' in window)) {
    return revealObserver;
  }

  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          revealElement(entry.target);
        }
      }
    },
    {
      threshold: 0.08,
      rootMargin: '0px 0px -20px 0px',
    }
  );

  return revealObserver;
}

/**
 * Kích hoạt hiệu ứng xuất hiện một lần khi phần tử [data-gs-reveal] vào vùng nhìn.
 */
export function observeReveals(root = document) {
  if (!root) return;
  const targets = [...root.querySelectorAll('[data-gs-reveal]')];
  if (targets.length === 0) return;

  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    targets.forEach(revealElement);
    return;
  }

  document.documentElement.classList.add('gs-motion-ready');
  const observer = getRevealObserver();
  const viewportCutoff = window.innerHeight * 0.96;

  const aboveFoldTargets = [];
  for (const el of targets) {
    if (el.classList.contains('is-revealed')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.top < viewportCutoff && rect.bottom > 0) {
      aboveFoldTargets.push(el);
    } else {
      observer?.observe(el);
    }
  }

  if (aboveFoldTargets.length > 0) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        aboveFoldTargets.forEach(revealElement);
      });
    });
  }
}

/**
 * Parallax nhẹ cho lớp nền .gs-hero-bg trên desktop khi hero nằm trong vùng nhìn.
 */
export function initHeroParallax(heroSelector = '.gs-hero') {
  const hero = document.querySelector(heroSelector);
  const bg = hero?.querySelector('.gs-hero-bg');
  if (!hero || !bg || typeof window === 'undefined') return () => {};

  const desktopMq = window.matchMedia(DESKTOP_QUERY);
  const motionMq = window.matchMedia(REDUCED_MOTION_QUERY);

  let isHeroVisible = true;
  let rafId = 0;

  const resetParallax = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    hero.style.setProperty('--gs-hero-parallax', '0px');
  };

  const isEnabled = () => desktopMq.matches && !motionMq.matches;

  const updateParallax = () => {
    rafId = 0;
    if (!isEnabled() || !isHeroVisible) return;

    const rect = hero.getBoundingClientRect();
    const heroHeight = Math.max(rect.height, 1);
    const progress = Math.min(1, Math.max(0, -rect.top / heroHeight));
    const offset = progress * 12;
    hero.style.setProperty('--gs-hero-parallax', `${offset.toFixed(1)}px`);
  };

  const scheduleUpdate = () => {
    if (!isEnabled() || !isHeroVisible || rafId) return;
    rafId = requestAnimationFrame(updateParallax);
  };

  let visibilityObserver = null;
  if ('IntersectionObserver' in window) {
    visibilityObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        isHeroVisible = entry.isIntersecting;
        if (isHeroVisible) scheduleUpdate();
      },
      { threshold: 0 }
    );
    visibilityObserver.observe(hero);
  }

  const handleEnvironmentChange = () => {
    if (!isEnabled()) {
      resetParallax();
    } else {
      scheduleUpdate();
    }
    if (motionMq.matches) {
      document.documentElement.classList.remove('gs-motion-ready');
      document.querySelectorAll('[data-gs-reveal]').forEach(revealElement);
    }
  };

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  desktopMq.addEventListener('change', handleEnvironmentChange);
  motionMq.addEventListener('change', handleEnvironmentChange);

  if (isEnabled()) {
    scheduleUpdate();
  }

  hero.querySelectorAll('.gs-hero-reveal').forEach((el) => {
    el.addEventListener('animationend', () => el.classList.add('is-settled'), { once: true });
  });

  return () => {
    resetParallax();
    visibilityObserver?.disconnect();
    window.removeEventListener('scroll', scheduleUpdate);
    desktopMq.removeEventListener('change', handleEnvironmentChange);
    motionMq.removeEventListener('change', handleEnvironmentChange);
  };
}
