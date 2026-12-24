// A code for something that a person has named: ten_ (organisation) or esite_ (facility), with small letters, numbers and "_" only.
// It is a suggestion that follows the name until somebody writes a code of their own. Core checks the form and refuses one that exists.
export const codeFrom = (prefix: 'ten_' | 'esite_', name: string): string => {
  const s = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40).replace(/_+$/, '');
  return prefix + s;
};
