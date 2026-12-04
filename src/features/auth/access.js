/** Admin và manager thấy mọi mục. Các role còn lại chỉ vào Studio. */
export function studioOnly(user) {
  const roles = user?.roles || [];
  return !roles.includes("admin") && !roles.includes("manager");
}
