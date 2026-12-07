/** Admin và manager thấy mọi mục; editor vào Studio và FX · template · nhạc; các role khác chỉ vào Studio. */
const RESTRICTED_SECTIONS = {
  editor: new Set(["studio", "fx"]),
};

export function studioOnly(user) {
  const roles = user?.roles || [];
  return !roles.includes("admin") && !roles.includes("manager");
}

export function canAccess(user, section) {
  if (!studioOnly(user)) return true;
  const key = section === "g2" ? "review" : (section || "studio");
  const roles = user?.roles || [];
  if (roles.some((r) => RESTRICTED_SECTIONS[r]?.has(key))) return true;
  return key === "studio";
}
