/* ==========================================================================
   DIF Consult — site behaviour
   ========================================================================== */

// Consultation form backend — Cloudflare Worker that emails via Resend from
// the info@ mailbox. After deploying the Worker, paste its URL here.
// See CONSULTATION-FORM-SETUP.md.
const CONSULTATION_ENDPOINT = 'https://throbbing-pine-de70.tight-bush-2238.workers.dev';

/* --------------------------------------------------------------------------
   Navbar: scrolled state, mobile menu, active link highlighting
   -------------------------------------------------------------------------- */

const navbar = document.getElementById('navbar');
const navToggle = document.getElementById('navToggle');
const navLinks = document.getElementById('navLinks');

function updateNavbar() {
    navbar.classList.toggle('scrolled', window.scrollY > 40);
}
window.addEventListener('scroll', updateNavbar, { passive: true });
updateNavbar();

navToggle.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    navToggle.classList.toggle('open', open);
    navToggle.setAttribute('aria-expanded', String(open));
});

function closeMobileMenu() {
    navLinks.classList.remove('open');
    navToggle.classList.remove('open');
    navToggle.setAttribute('aria-expanded', 'false');
}

navLinks.querySelectorAll('a, button').forEach((el) => {
    el.addEventListener('click', closeMobileMenu);
});

// Highlight the nav link of the section currently in view
const sections = document.querySelectorAll('section[id]');
const linkMap = new Map(
    Array.from(document.querySelectorAll('.nav-link')).map((link) => [
        link.getAttribute('href').slice(1),
        link,
    ])
);

const sectionObserver = new IntersectionObserver(
    (entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            document.querySelectorAll('.nav-link').forEach((l) => l.classList.remove('active'));
            const link = linkMap.get(entry.target.id);
            if (link) link.classList.add('active');
        });
    },
    { rootMargin: '-40% 0px -55% 0px' }
);
sections.forEach((s) => sectionObserver.observe(s));

/* --------------------------------------------------------------------------
   Scroll reveal
   -------------------------------------------------------------------------- */

// ?noanim disables entrance animations (also a fallback for testing tools)
const noAnim = new URLSearchParams(location.search).has('noanim');

// Once the entrance finishes, drop the reveal classes: .reveal.visible keeps
// `transform` claimed and would override card :hover lift effects otherwise.
function finishReveal(el) {
    const done = (e) => {
        if (e.target !== el) return;
        el.classList.remove('reveal', 'visible');
        el.removeEventListener('transitionend', done);
    };
    el.addEventListener('transitionend', done);
}

if (noAnim) {
    document.documentElement.style.scrollBehavior = 'auto';
    document.querySelectorAll('.reveal').forEach((el) => el.classList.remove('reveal'));
} else {
    const revealObserver = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    finishReveal(entry.target);
                    revealObserver.unobserve(entry.target);
                }
            });
        },
        { threshold: 0.12 }
    );
    document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));
}

/* --------------------------------------------------------------------------
   Hero KPI counters
   -------------------------------------------------------------------------- */

function animateCounter(el) {
    const target = parseInt(el.dataset.count, 10);
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    const duration = 1600;
    const start = performance.now();

    function tick(now) {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = prefix + Math.round(target * eased) + suffix;
        if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
}

const counterObserver = new IntersectionObserver(
    (entries) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                animateCounter(entry.target);
                counterObserver.unobserve(entry.target);
            }
        });
    },
    { threshold: 0.6 }
);
document.querySelectorAll('.kpi-value[data-count]').forEach((el) => {
    if (noAnim) {
        el.textContent = (el.dataset.prefix || '') + el.dataset.count + (el.dataset.suffix || '');
    } else {
        counterObserver.observe(el);
    }
});

/* --------------------------------------------------------------------------
   Hero mouse parallax (fine pointers only, respects reduced motion)
   -------------------------------------------------------------------------- */

const heroSection = document.querySelector('.hero');
const heroVisual = document.querySelector('.hero-visual');
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

if (heroSection && heroVisual && !prefersReducedMotion && window.matchMedia('(pointer: fine)').matches) {
    heroSection.addEventListener('mousemove', (e) => {
        if (heroVisual.classList.contains('reveal') && !heroVisual.classList.contains('visible')) return;
        const rect = heroSection.getBoundingClientRect();
        const dx = (e.clientX - rect.left) / rect.width - 0.5;
        const dy = (e.clientY - rect.top) / rect.height - 0.5;
        heroVisual.style.transform = `translate(${dx * 14}px, ${dy * 10}px)`;
    });
    heroSection.addEventListener('mouseleave', () => {
        heroVisual.style.transform = '';
    });
}

/* --------------------------------------------------------------------------
   Whole-card click: clicking anywhere on a card triggers its link/button.
   The CSS stretched-link overlay covers anchor cards, but browsers make
   <button> its own containing block, so button cards need this fallback.
   -------------------------------------------------------------------------- */

document.querySelectorAll('.service-card, .highlight-card').forEach((card) => {
    const link = card.querySelector('.service-link');
    if (!link) return;
    card.style.cursor = 'pointer';
    card.addEventListener('click', (e) => {
        if (e.target.closest('.service-link')) return; // native click already handles it
        if (window.getSelection().toString()) return; // don't hijack text selection
        link.click();
    });
});

/* --------------------------------------------------------------------------
   Consultation modal
   -------------------------------------------------------------------------- */

const consultationModal = document.getElementById('consultationModal');
const consultationForm = document.getElementById('consultationForm');
const consultationStatusMessage = document.getElementById('consultationStatusMessage');
const consultSubmitBtn = document.getElementById('consultSubmitBtn');

function openConsultationModal(subject) {
    if (typeof subject === 'string' && subject) {
        document.getElementById('subject').value = subject;
    }
    consultationModal.classList.add('active');
    document.body.style.overflow = 'hidden';
    setTimeout(() => document.getElementById('firstName').focus(), 350);
}

function closeConsultationModal() {
    consultationModal.classList.remove('active');
    document.body.style.overflow = 'auto';
}

consultationModal.addEventListener('click', (e) => {
    if (e.target === consultationModal) closeConsultationModal();
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && consultationModal.classList.contains('active')) {
        closeConsultationModal();
    }
});

/* --------------------------------------------------------------------------
   Consultation form submission (Google Apps Script backend)
   -------------------------------------------------------------------------- */

function setStatus(type, message) {
    consultationStatusMessage.className = `status-message ${type}`;
    consultationStatusMessage.textContent = message;
}

consultationForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!consultationForm.reportValidity()) return;

    const formData = new FormData(consultationForm);
    const data = {
        firstName: formData.get('firstName').trim(),
        lastName: formData.get('lastName').trim(),
        email: formData.get('email').trim(),
        subject: formData.get('subject').trim(),
        message: formData.get('message').trim(),
        company: formData.get('company') || '', // spam honeypot (hidden field)
        turnstileToken: formData.get('cf-turnstile-response') || '', // Cloudflare bot check
        timestamp: new Date().toISOString(),
        type: 'consultation',
    };

    consultSubmitBtn.disabled = true;
    consultSubmitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
    setStatus('pending', 'Submitting your request...');

    try {
        const response = await fetch(CONSULTATION_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' }, // text/plain avoids a CORS preflight; the Worker parses JSON
            body: JSON.stringify(data),
        });

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        setStatus('success', '✅ Request submitted! We will reach out within 1–3 working days.');
        consultationForm.reset();
        if (window.turnstile) window.turnstile.reset();

        setTimeout(() => {
            consultSubmitBtn.disabled = false;
            consultSubmitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Request';
            setStatus('', '');
            closeConsultationModal();
        }, 3000);
    } catch (error) {
        console.error('Error submitting consultation form:', error);
        setStatus('error', `❌ Something went wrong. Please try again or email ${CONTACT_EMAIL}.`);
        consultSubmitBtn.disabled = false;
        consultSubmitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Request';
        if (window.turnstile) window.turnstile.reset();
    }
});

/* --------------------------------------------------------------------------
   Email — assembled at runtime so the address never appears as raw text in
   the page source (or in this file's source). Harvesting bots scrape static
   HTML/JS and don't run this; Googlebot does, so SEO/structured data keep the
   address while scrapers see nothing. Built from parts so a regex sweep of
   main.js won't match a contiguous address either.
   -------------------------------------------------------------------------- */

const CONTACT_EMAIL = ['info', 'difconsult.com'].join('@');

// 1) Visible contact links: <a class="email-link" data-user data-domain>
document.querySelectorAll('a.email-link').forEach((a) => {
    const user = a.getAttribute('data-user');
    const domain = a.getAttribute('data-domain');
    if (!user || !domain) return;
    const address = `${user}@${domain}`;
    a.setAttribute('href', `mailto:${address}`);
    const text = a.querySelector('.email-text');
    if (text) text.textContent = address;
    else a.appendChild(document.createTextNode(address));
});

// 2) Structured data: inject the email back into the JSON-LD so Googlebot
//    (which renders JS) still gets it, without exposing it in static source.
const ld = document.getElementById('ld-org');
if (ld) {
    try {
        const data = JSON.parse(ld.textContent);
        data.email = CONTACT_EMAIL;
        if (Array.isArray(data.contactPoint) && data.contactPoint[0]) {
            data.contactPoint[0].email = CONTACT_EMAIL;
        }
        ld.textContent = JSON.stringify(data);
    } catch (e) { /* leave structured data untouched on parse failure */ }
}

/* --------------------------------------------------------------------------
   Footer year
   -------------------------------------------------------------------------- */

document.getElementById('year').textContent = new Date().getFullYear();
