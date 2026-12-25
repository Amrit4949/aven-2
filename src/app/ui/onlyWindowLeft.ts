import type { FocusEvent } from 'react';

/** Another window took the focus and this field will have it again: nobody has left the field. A name that is
    being typed must not be kept half done because a message came up. */
export const onlyWindowLeft = (e: FocusEvent): boolean => document.activeElement === e.currentTarget;
