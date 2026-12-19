/**
 * Tailwind Play CDN theme configuration.
 * Kept external so Content-Security-Policy can disallow script-src 'unsafe-inline'.
 */
tailwind.config = {
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef2ff',
          100: '#e0e7ff',
          500: '#6366f1',
          600: '#4f46e5',
          700: '#4338ca',
          900: '#312e81'
        }
      }
    }
  }
};
