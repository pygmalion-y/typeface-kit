/**
 * Auto-registering `<type-specimen>` entrypoint (used by Astro components and drop-in script tags).
 */
import { defineSpecimenElement } from './element-class';

export { TypefaceSpecimenElement, defineSpecimenElement } from './element-class';

defineSpecimenElement();
