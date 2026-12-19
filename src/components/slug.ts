/** An id of a node or a team: the API's slug pattern. [SPEC-model-05] */
export const idPattern = /^[a-z0-9][a-z0-9-]{1,62}$/;
export const idMessage = "Use 2–63 lowercase letters, digits or hyphens, starting with a letter or digit";

/** An id of an edge type: the API's pattern for edge type ids. [SPEC-admin-01] */
export const edgeTypeIdPattern = /^[a-z][a-z0-9_]{1,62}$/;
export const edgeTypeIdMessage = "Use 2–63 lowercase letters, digits or underscores, starting with a letter";
