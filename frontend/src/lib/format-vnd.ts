const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2, useGrouping: true });

export const formatVnd = (value: number) => `${number.format(value)} VNĐ`;
