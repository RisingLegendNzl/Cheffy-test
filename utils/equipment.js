/**
 * utils/equipment.js
 * ===================
 * What someone says about their kitchen in the box for what they feel like eating: "I only have an air fryer", "no oven". The recipes are
 * written for that. Only the words about the kitchen are passed on: the rest is about other dishes, and would end up in every recipe.
 */

'use strict';

const { withoutPrivate } = require('./claims');

const KIT = 'air ?fryers?|slow cookers?|crock ?pots?|pressure cookers?|instant pots?|multi ?cookers?|thermomix(?:es)?|rice cookers?|microwaves?|ovens?|stoves?|stove ?tops?|cook ?tops?|hot ?plates?|induction|camp(?:ing)? stoves?|bbqs?|barbecues?|grills?|smokers?|sous[- ]vide|blenders?|food processors?|stick blenders?|woks?|cast[- ]iron(?: pans?| skillets?)?|dutch ovens?|griddles?|sandwich press(?:es)?|toasters?|pizza (?:oven|stone)s?|steamers?|(?:meat )?thermometers?';
const HAS_KIT = new RegExp(`\\b(?:${KIT})\\b`, 'i');
// Kitchen words that say something about the kitchen, and not only what kind of dish they'd like: "bbq chicken" isn't about a barbecue
const ABOUT_IT = /\b(?:have|has|got|own|use|using|only|just|no|without|don['’]?t|haven['’]?t|can['’]?t|broken|kitchen|equipment|in (?:the|my|an?)|with (?:the|my|an?))\b/i;
const LONGEST = 200;

/** "I only have an air fryer. No oven". Empty when they say nothing about it. */
function equipmentIn(text) {
  const parts = withoutPrivate(text).split(/[.;!?\n]+|,(?! (?:and|or)\b)/).map((part) => part.trim());
  return parts.filter((part) => HAS_KIT.test(part) && ABOUT_IT.test(part)).join('. ').replace(/["\s]+/g, ' ').trim().slice(0, LONGEST);
}

module.exports = { equipmentIn };
