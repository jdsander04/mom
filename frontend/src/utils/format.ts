export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const money = (amount: number) => `$${amount.toFixed(2)}`;
