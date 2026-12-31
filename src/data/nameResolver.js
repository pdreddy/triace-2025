// The web app's name resolver: the shared PPRC one, with this project's name decisions (scripts/migration/name-decisions.json).
import decisions from '../../scripts/migration/name-decisions.json' with { type: 'json' };
import { makeResolver as resolverFor } from '@pprc/core/nameResolver.js';

export const makeResolver = (list = []) => resolverFor(list, decisions);
