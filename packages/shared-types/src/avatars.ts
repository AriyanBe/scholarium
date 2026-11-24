/** Stable IDs are persisted in Supabase Auth app metadata. */
export const portraits = [
  ["newton", "Isaac Newton", "Physics"],
  ["einstein", "Albert Einstein", "Theoretical physics"],
  ["curie", "Marie Curie", "Physics and chemistry"],
  ["darwin", "Charles Darwin", "Natural history"],
  ["tesla", "Nikola Tesla", "Electrical engineering"],
  ["galileo", "Galileo Galilei", "Astronomy"],
  ["mendel", "Gregor Mendel", "Genetics"],
  ["pasteur", "Louis Pasteur", "Microbiology"],
  ["franklin", "Rosalind Franklin", "X-ray crystallography"],
  ["cajal", "Santiago Ramón y Cajal", "Neuroscience"],
  ["turing", "Alan Turing", "Computer science"],
  ["lovelace", "Ada Lovelace", "Mathematics"],
  ["faraday", "Michael Faraday", "Electromagnetism"],
  ["maxwell", "James Clerk Maxwell", "Mathematical physics"],
  ["feynman", "Richard Feynman", "Theoretical physics"],
  ["bohr", "Niels Bohr", "Atomic physics"],
  ["mendeleev", "Dmitri Mendeleev", "Chemistry"],
  ["mcclintock", "Barbara McClintock", "Cytogenetics"],
  ["linnaeus", "Carl Linnaeus", "Taxonomy"],
  ["avicenna", "Avicenna (Ibn Sina)", "Medicine"],
  ["biruni", "Al-Biruni", "Astronomy and geodesy"],
  ["haytham", "Ibn al-Haytham", "Optics"],
  ["anning", "Mary Anning", "Paleontology"],
  ["noether", "Emmy Noether", "Mathematics"],
  ["planck", "Max Planck", "Quantum theory"],
] as const;
export type AvatarId = (typeof portraits)[number][0];
export function isAvatarId(value: unknown): value is AvatarId {
  return portraits.some(([id]) => id === value);
}
