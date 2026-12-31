import {useEffect} from 'react';

export const SITE_NAME = 'SolveraDerma';
export const DEFAULT_TITLE = 'SolveraDerma | Advance Skincare Solution';
export const DEFAULT_DESCRIPTION = 'SolveraDerma — Advance Skincare Solution. Explore skincare products, collections and our journal.';

const pageTitles = {
  '/': '',
  '/about': 'About Us',
  '/consultation': 'Doctor Consultation',
  '/admin/consultations': 'Doctor Consultations',
  '/admin/about': 'Manage About Us',
  '/admin/testimonials': 'Customer Testimonials',
  '/admin/reviews': 'Product Reviews',
  '/shop': 'Shop All Skincare Products',
  '/categories': 'Shop by Category',
  '/collections': 'Our Collections',
  '/journal': 'Skincare Journal',
  '/wishlist': 'My Wishlist',
  '/cart': 'Shopping Cart',
  '/checkout': 'Checkout',
  '/register': 'Create an account',
  '/login': 'Login & Register',
  '/account': 'My Account',
  '/account/addresses': 'My Addresses',
  '/account/orders': 'My Orders',
  '/account/notifications': 'Notifications',
  '/help': 'Contact Us',
  '/faq': 'Frequently Asked Questions',
  '/terms': 'Terms & Conditions',
  '/privacy': 'Privacy Policy',
  '/shipping': 'Shipping & Delivery',
  '/returns': 'Returns & Refunds',
  '/admin': 'Admin Dashboard',
  '/admin/analytics': 'Traffic Analytics',
  '/admin/products': 'Manage Products',
  '/admin/posts': 'Manage Blogs',
  '/admin/orders': 'Manage Orders',
  '/admin/users': 'Manage Users',
  '/admin/media': 'Media Library',
  '/admin/settings': 'Store Settings',
  '/admin/categories': 'Manage Categories',
  '/admin/collections': 'Manage Collections',
  '/skin-concerns': 'Shop by Skin Concern',
  '/admin/skin-concerns': 'Manage Skin Concerns',
  '/admin/rewards': 'Reward Coins',
  '/account/rewards': 'My Reward Coins',
  '/admin/coupons': 'Manage Coupons',
  '/admin/tax': 'Tax Settings',
  '/admin/delivery': 'Delivery Settings',
  '/admin/banners': 'Manage Banners',
  '/admin/social': 'Social Media Settings',
  '/admin/policies': 'Store Policies',
  '/admin/inquiries': 'Customer Inquiries',
  '/admin/activity': 'Activity Log',
};

export function routeSEO(pathname, search = '') {
  const path = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);
  const detail = /^\/(shop|journal)\/[^/]+$/.test(path);
  let title = pageTitles[path] ?? 'Page Not Found';

  if (path === '/shop' || path === '/journal') {
    const query = params.get('q')?.trim();
    title = query ? 'Search Results for ' + query :
      params.get('category') || params.get('collection') || params.get('tag') || title;
  } else if (/^\/(account|admin)\/orders\/[^/]+\/invoice$/.test(path)) {
    title = 'Order Invoice';
  } else if (/^\/(account|admin)\/orders\/[^/]+$/.test(path)) {
    title = 'Order Details';
  } else if (/^\/admin\/products\/[^/]+$/.test(path)) {
    title = 'Product Editor';
  } else if (/^\/admin\/testimonials\/[^/]+$/.test(path)) {
    title = path.endsWith('/new') ? 'Add Testimonial' : 'Edit Testimonial';
  } else if (/^\/admin\/reviews\/[^/]+$/.test(path)) {
    title = 'Review Details';
  } else if (/^\/admin\/posts\/[^/]+$/.test(path)) {
    title = 'Blog Editor';
  }

  return {title, detail};
}

export function formatTitle(title) {
  const value = typeof title === 'string' ? title.trim() : '';
  if (!value) return DEFAULT_TITLE;
  // Respect an SEO title that already contains the store name.
  return /\bsolveraderma\b/i.test(value) ? value : value + ' | ' + SITE_NAME;
}

export function usePageSEO(title, description, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    document.title = formatTitle(title);
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.content = description?.trim() || DEFAULT_DESCRIPTION;
  }, [title, description, enabled]);
}
