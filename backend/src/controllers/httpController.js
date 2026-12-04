import { timeDto } from "../utils/apiUtils.js";

function serialize(value) {
  if (Array.isArray(value)) return value.map(serialize);
  if (!value || typeof value !== "object") return value;

  // Chuẩn hóa ID và ngày giờ tại biên HTTP để các Service giữ kiểu dữ liệu của MySQL.
  const fields = [];
  for (const [key, fieldValue] of Object.entries(value)) {
    if (key === "session") continue;

    let serialized;
    if (key === "id" || key.endsWith("_id")) {
      serialized = fieldValue == null ? null : String(fieldValue);
    } else if (/_(at|until)$/.test(key)) {
      serialized = timeDto(fieldValue);
    } else {
      serialized = serialize(fieldValue);
    }
    fields.push([key, serialized]);
  }
  return Object.fromEntries(fields);
}

export function endpoint(serviceAction, status = 200) {
  return async (req, res) => {
    const result = await serviceAction({
      actor: req.actor,
      body: req.body ?? {},
      params: req.params,
      query: req.query,
      headers: req.headers,
    });
    // Danh sách phân trang đã kèm data và meta. Kết quả đơn được bọc bằng data ở đây.
    const payload = result?.meta ? result : { data: result };
    res.status(status).json(serialize(payload));
  };
}
