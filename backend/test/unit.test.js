import test from "node:test";
import assert from "node:assert/strict";
import {cents,decimal,dateTime,id,month} from "../src/utils/apiUtils.js";
import {transaction} from "../src/models/database.js";
import {hashPassword} from "../src/services/authService.js";
import {aiReply} from "../src/services/aiService.js";

test("Tiền DECIMAL giữ chính xác và từ chối phần lẻ vượt hai chữ số",()=>{
  assert.equal(decimal(cents("999999999999.99",14)-cents("0.01")),"999999999999.98");
  assert.throws(()=>cents("1.001"));
});
test("ID BIGINT và ngày giờ Final",()=>{
  assert.equal(id("9223372036854775807"),"9223372036854775807");
  assert.throws(()=>id("9223372036854775808"));
  assert.equal(dateTime("2026-12-03T01:00:00Z"),"2026-12-03 08:00:00");
  assert.throws(()=>dateTime("2026-12-03T24:00:00+07:00"));
  assert.throws(()=>month("2026-12-02"));
});
test("Mật khẩu được hash với salt ngẫu nhiên",async()=>{
  await assert.rejects(hashPassword("Abc12"), { code: "INVALID_INPUT" });
  const [first,second]=await Promise.all([hashPassword("Abc123"),hashPassword("Abc123")]);
  assert.match(first,/^scrypt\$/);
  assert.notEqual(first,second);
});
test("Transaction rollback và release nếu công việc lỗi",async()=>{
  const calls=[];
  const connection=Object.fromEntries(["query","beginTransaction","commit","rollback","release"].map(name=>[name,()=>calls.push(name)]));
  await assert.rejects(transaction(async()=>{calls.push("work");throw Error("test");},{getConnection:()=>connection}));
  assert.deepEqual(calls,["query","beginTransaction","work","rollback","release"]);
});
test("AI mock có nhãn và lỗi live không tự fallback",async()=>{
  process.env.AI_MODE="mock";
  const mock=await aiReply("report","Ôn tập");
  assert.equal(mock.mode,"mock");
  assert.match(mock.text,/Mô phỏng/);
  process.env.AI_MODE="live";
  delete process.env.AI_API_KEY;
  await assert.rejects(aiReply("chat","hi"),error=>error.status===503);
});
