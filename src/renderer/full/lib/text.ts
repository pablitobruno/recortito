/** Primera letra en mayúscula, para los textos relativos que abren una línea. */
export const sentence = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
