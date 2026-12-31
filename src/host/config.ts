/** The Google Sheet backend's web app address, ending in /exec. It's fine for this to be public. The one-file preview always runs the sample market. */
export const SCRIPT_URL: string = import.meta.env.MODE === 'single' ? '' : import.meta.env.VITE_APPS_SCRIPT_URL || 'https://script.google.com/macros/s/AKfycbxK3qV-ZKjtoWeMlBPfohzeDqVw_LUdDJmq8p2talrPnHU2jWeHqQWCJ81Ye-OwhQ0P/exec';
