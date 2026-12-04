// mysql2 gửi Number dưới dạng DOUBLE, trong khi TiDB yêu cầu số nguyên ở LIMIT/OFFSET.
// Chỉ nội suy số nguyên đã kiểm tra. Các bộ lọc vẫn dùng dấu ?.
export function sqlPage({ page_size, offset }) {
  if (!Number.isSafeInteger(page_size) || page_size < 1 ||
      !Number.isSafeInteger(offset) || offset < 0) throw new TypeError('Phân trang không hợp lệ');
  return `LIMIT ${page_size} OFFSET ${offset}`;
}
