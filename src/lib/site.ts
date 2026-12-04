// Single source of truth for contact/social links, referenced by
// ContactSection, Footer, resume.astro and AlsoShipped (as the
// placeholder repo link for client work with no public source).
export const SITE = {
  name: 'Mohamed Ramadan',
  email: 'mohamedahmedramadan154@gmail.com',
  github: 'https://github.com/mohamed155',
  linkedin: 'https://www.linkedin.com/in/mohamed-ahmed-ramadan',
  resume: 'https://drive.google.com/file/d/1JTkezq7VtzipKd-Dh3PjRgJrMdgU3M-C/view?usp=sharing'
} as const;

// Cloudflare Turnstile site key for the contact form. Public by design; the
// matching secret lives only in the Worker (wrangler secret put TURNSTILE_SECRET).
export const TURNSTILE_SITEKEY = '0x4AAAAAAGfQM3_HcqnlrZjJ';
