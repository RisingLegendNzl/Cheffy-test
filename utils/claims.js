/**
 * utils/claims.js
 * ================
 * An AI writes the names of the dishes and the recipes, and now and then it promises something: "Heart-Healthy Salmon Bowl",
 * "great for your immune system". Cheffy can't stand behind that, so it's taken out. What Cheffy itself says about food is in
 * web/src/helpers/pairing.js and web/src/helpers/focus.js.
 */

'use strict';

const BODY = '(?:libido|immun(?:e|ity)(?: system)?|testosterone|hormones?|metabolism|energy levels?|stamina|mood|circulation|blood flow|fertility|virility|potency|sex drive|heart(?: health)?|brain(?: power| health)?|gut health)';
const CLAIMS = [
  /\b(?:heart|gut|brain|skin|hormone|hormonal)[- ](?:healthy|healing|friendly|boosting|balancing)\b/i,
  new RegExp(`\\b${BODY}[- ](?:boost(?:ing|er|s)?|enhanc(?:ing|er|es)|rais(?:ing|es)|lift(?:ing|er|s)|improv(?:ing|es)|support(?:ing)?)\\b`, 'i'),
  new RegExp(`\\b(?:boost|raise|improve|increase|enhance|support|balance|strengthen)(?:s|ing)? (?:your |the )?${BODY}\\b(?!\\s+(?:is|and simmer))`, 'i'),
  /\b(?:libido|aphrodisiacs?|testosterone|virility|sex(?:ual(?:ly)?)?[- ](?:drive|performance|health|desire|appetite|function|stamina|arousal|life)|arous(?:al|ing)|erect(?:ions?|ile)|sexy|seductive|sensual)\b/i,
  /\b(?:lower|reduce|cut|prevent|fight)(?:s|ing)? (?:your |the |high )?(?:blood pressure|cholesterol|inflammation|cancer|disease|(?:the )?risk of)\b/i,
  /\b(?:good|great|excellent|perfect|brilliant) for (?:your |the )(?:heart|libido|circulation|blood|hormones?|immun\w+|skin|brain|gut|health|sex\w*|love life|body)\b/i,
  /\banti[- ]?(?:inflammatory|age?ing)\b|\bdetox\w*\b|\bsuper[- ]?foods?\b|\bin the mood\b|\bfat[- ]burning\b/i,
];

const PRIVATE = /\b(?:libido|aphrodisiacs?|sex(?:ual(?:ly)?)?[- ](?:drive|performance|health|desire|appetite|function|stamina|arousal|life)|sexy)(?:[- ](?:boost(?:ing|er|s)?|enhanc(?:ing|er)|friendly|foods?|focus(?:ed|sed)?))?\b/gi;
/** What somebody typed about their sex life isn't the AI's business: it hears which foods the menu is about, from utils/focus.js. */
const withoutPrivate = (text) => String(text ?? '').replace(PRIVATE, ' ').replace(/\s+/g, ' ').replace(/ ([,.;])/g, '$1').replace(/^[\s,.;&-]+|[\s,;&-]+$/g, '').replace(/,(?: ?,)+/g, ',').trim();

/** The words that promise something for somebody's health. Null when there are none. */
const claimIn = (text) => { for (const pattern of CLAIMS) { const found = pattern.exec(String(text ?? '')); if (found) return found[0]; } return null; };

/**
 * A text without them.
 * @param {string} text - A dish's name. isText: it's sentences, and the ones with a claim go
 */
function withoutClaims(text, { isText = false } = {}) {
  let left = String(text ?? '').trim();
  if (isText) return (left.match(/[^.!?]+(?:[.!?]+|$)/g) || []).filter((sentence) => !claimIn(sentence)).join('').trim();
  for (let found = claimIn(left); found; found = claimIn(left)) left = left.replace(found, ' ').replace(/\s+/g, ' ').replace(/^[\s,&-]+|[\s,&-]+$/g, '');
  return left;
}

module.exports = { claimIn, withoutClaims, withoutPrivate };
