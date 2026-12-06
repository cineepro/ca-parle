// functions/rate-vanessa-message/src/logic.js — vérification des droits (pur, testé)

/** Peut-on noter ce message ? Seul un participant de la conversation (qui a le droit de lecture) le peut. */
export function canRate(message, callerId) {
    if (!callerId || !Array.isArray(message?.$permissions)) return false;
    return message.$permissions.some((p) => p === `read("user:${callerId}")`);
}
