// Single source of truth for how soon Michael replies to a message.
//
// HTML picks it up through the {{REPLY_TIME}} token substituted in
// vite.config.js. webhook-server cannot import this file (Railway builds only
// that directory), so lib/lead-ack.js keeps its own REPLY_TIME, and
// lead-ack.test.js fails if the two disagree. Any reply-time wording in the
// Jotform request form is edited in Jotform and has to be changed there by
// hand.
export const REPLY_TIME = "two business days";
