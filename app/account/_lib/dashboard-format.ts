export function countLabel(value: number, singular: string, plural = `${singular}s`) {
  return `${value.toLocaleString()} ${value === 1 ? singular : plural}`
}

export function attendanceReviewLabel(value: number) {
  return `${countLabel(value, "session")} ${value === 1 ? "needs" : "need"} attendance`
}
