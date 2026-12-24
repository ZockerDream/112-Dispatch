export class ApiError extends Error {
  constructor(public status: number, public code: string, public detail?: unknown) {
    super(code);
  }
}
export const badRequest = (code: string, detail?: unknown) => new ApiError(400, code, detail);
export const unauthorized = (code = "unauthorized") => new ApiError(401, code);
export const forbidden = (code = "forbidden") => new ApiError(403, code);
export const notFound = (code = "not_found") => new ApiError(404, code);
export const conflict = (code: string) => new ApiError(409, code);
