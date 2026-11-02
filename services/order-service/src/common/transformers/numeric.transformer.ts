export const columnNumericTransformer = {
  to: (data: number): number => data,
  from: (data: string | number | null | undefined): number => {
    if (data === null || data === undefined) return 0;
    const num = Number(data);
    return isNaN(num) ? 0 : Math.round(num);
  },
};

export const columnDecimalTransformer = {
  to: (data: number): number => data,
  from: (data: string | number | null | undefined): number => {
    if (data === null || data === undefined) return 0;
    const num = Number(data);
    return isNaN(num) ? 0 : num;
  },
};

export const nullableNumericTransformer = {
  to: (data: number | null | undefined): number | null =>
    data === null || data === undefined ? null : data,
  from: (data: string | number | null | undefined): number | null => {
    if (data === null || data === undefined) return null;
    const num = Number(data);
    return isNaN(num) ? null : Math.round(num);
  },
};
