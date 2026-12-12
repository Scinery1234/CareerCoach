// Import this FIRST in a test file that exercises a feature switched off in features.js, so the
// feature's own code is still tested. Each test file runs in its own process, so this changes
// nothing for the other files.
import { FEATURES } from '../../features.js'
for (const k of Object.keys(FEATURES)) FEATURES[k] = true
