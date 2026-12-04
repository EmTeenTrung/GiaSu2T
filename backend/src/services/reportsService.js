import { pool, transaction } from "../models/database.js";
import * as model from "../models/reportsModel.js";
import { audit, notify } from "../models/auditModel.js";
import { aiReply, aiKey, reserveAi } from "./aiService.js";
import { scopedSession } from "./sessionsService.js";
import {
  assert,
  found,
  permit,
  id,
  nullableId,
  text,
  optional,
  pagination,
  listed,
} from "../utils/apiUtils.js";

export async function listReports({ actor, query }) {
  permit(actor, "admin", "parent", "tutor");
  const page = pagination(query),
    { rows, total } = await model.reports(
      pool,
      actor,
      page,
      nullableId(query.student_id),
      nullableId(query.class_id),
    );
  return listed(
    rows.map((row) => safeReport(actor, row)),
    page,
    total,
  );
}

function safeReport(actor, row) {
  if (actor.role !== "parent") return row;
  const { id, session_id, student_id, tutor_id, final_text, status, sent_at, start_at, end_at, tutor_name } =
    row;
  return { id, session_id, student_id, tutor_id, final_text, status, sent_at, start_at, end_at, tutor_name };
}

export async function getReport({ actor, params }) {
  permit(actor, "admin", "parent", "tutor");
  return safeReport(actor, found(await model.report(pool, id(params.id), actor)));
}

export function createReport({ actor, params, body }) {
  permit(actor, "tutor");
  return transaction(async (conn) => {
    const { session } = await scopedSession(conn, actor, id(params.id));
    assert(session.status === "done", "Chỉ báo cáo buổi đã hoàn thành", 409, "CONFLICT");
    const reportId = await model.createReport(
      conn,
      session,
      text(body.bullets, "bullets", 10000),
      optional(body.final_text, "final_text", 12000),
    );
    await audit(conn, actor, "report.created", "session_report", reportId);
    return { id: reportId, status: "draft" };
  });
}

export function updateReport({ actor, params, body }) {
  permit(actor, "tutor");
  return transaction(async (conn) => {
    const report = found(await model.report(conn, id(params.id), actor, true));
    assert(report.status !== "sent", "Báo cáo đã gửi", 409, "REPORT_LOCKED");
    const bullets = body.bullets === undefined ? report.bullets : text(body.bullets, "bullets", 10000);
    const finalText =
      body.final_text === undefined ? report.final_text : optional(body.final_text, "final_text", 12000);
    await model.updateReport(conn, report.id, bullets, finalText, report.bullets !== bullets);
    await audit(conn, actor, "report.updated", "session_report", report.id);
    return { id: report.id, status: "draft" };
  });
}

export const handleReport =
  (action) =>
  ({ actor, params }) => {
    permit(actor, "admin");
    return transaction(async (conn) => {
      const report = found(await model.report(conn, id(params.id), actor, true));
      const send = action === "send";
      assert(
        send ? report.status === "approved" : report.status === "draft" && report.final_text,
        "Báo cáo chưa đủ điều kiện chuyển bước",
        409,
        "CONFLICT",
      );
      if (send) {
        await model.sendReport(conn, report.id);
        const { classroom } = await scopedSession(conn, actor, report.session_id);
        await notify(
          conn,
          classroom.parent_user_id,
          "report.sent",
          "Có báo cáo buổi học mới",
          "/session-reports/" + report.id,
        );
      } else await model.approveReport(conn, report.id, actor.id);
      await audit(conn, actor, "report." + action, "session_report", report.id);
      return { id: report.id, status: send ? "sent" : "approved" };
    });
  };

export async function generateReport({ actor, params, headers }) {
  permit(actor, "tutor");
  const sessionReportId = id(params.id),
    key = aiKey(headers);
  const original = await transaction(async (conn) => {
    const report = found(await model.report(conn, sessionReportId, actor, true));
    assert(report.status === "draft", "Chỉ sinh AI cho bản nháp", 409, "REPORT_LOCKED");
    await reserveAi(conn, actor, null, "report", "session_report", report.id, key);
    return report;
  });
  const reply = await aiReply("report", original.bullets);
  return transaction(async (conn) => {
    const report = found(await model.report(conn, sessionReportId, actor, true));
    assert(
      report.status === "draft" &&
        report.bullets === original.bullets &&
        report.final_text === original.final_text &&
        report.ai_draft === original.ai_draft &&
        report.updated_at === original.updated_at,
      "Bản nháp đã đổi trong lúc AI xử lý",
      409,
      "REPORT_CHANGED",
    );
    await model.storeAiDraft(conn, report.id, reply.text, reply.mode);
    await audit(conn, actor, "report.ai_generated", "session_report", report.id);
    return { id: report.id, ai_draft: reply.text, ai_mode: reply.mode };
  });
}
