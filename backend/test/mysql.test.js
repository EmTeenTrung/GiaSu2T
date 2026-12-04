import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomBytes,randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {setTimeout as delay} from "node:timers/promises";
import mysql from "mysql2/promise";
import { makeTiDBGrants, makeTiDBSchema } from '../scripts/tidb-schema.js';

const tidb = process.env.GIASU_TEST_ENGINE === 'tidb';

test(`Luồng Gia sư 2T Final trên ${tidb ? 'TiDB' : 'MySQL'} Docker độc lập`,{timeout:180000},async t=>{
  const schemaPath = process.env.GIASU_FINAL_SCHEMA || new URL('../GiaSu2T_Final.sql', import.meta.url);
  const mysqlSchema = await readFile(schemaPath, 'utf8');
  const source = tidb ? makeTiDBSchema(mysqlSchema) : mysqlSchema;
  const sql=source.replace(/^CREATE DATABASE IF NOT EXISTS giasu2t\b/m,"CREATE DATABASE IF NOT EXISTS giasu2t_final_test")
    .replace(/^USE giasu2t;/m,"USE giasu2t_final_test;");
  assert.notEqual(sql,source);
  assert.equal((sql.match(/^CREATE TABLE IF NOT EXISTS /gm)??[]).length,33);
  const password=randomBytes(32).toString("hex"),name="giasu2t-final-test-"+randomUUID();
  const docker=(...args)=>execFileSync("docker",args,{encoding:"utf8",env:{...process.env,MYSQL_ROOT_PASSWORD:password}}).trim();
  const internalPort = tidb ? 4000 : 3306;
  const imageArgs = tidb
    ? ['--tmpfs', '/tmp/giasu2t-test', 'pingcap/tidb:v8.5.4', '--store=unistore', '--path=/tmp/giasu2t-test', '--host=0.0.0.0']
    : ['--tmpfs', '/var/lib/mysql', '-e','MYSQL_ROOT_PASSWORD','-e','MYSQL_ROOT_HOST=%','mysql:8.4'];
  const container=docker('run','--pull','never','-d','--rm','--name',name,'-p',`127.0.0.1::${internalPort}`,...imageArgs);
  assert.match(container,/^[a-f0-9]{64}$/);
  t.after(()=>docker("stop","-t","1",container));
  const port=Number(docker("port",container,`${internalPort}/tcp`).split(":").at(-1));
  assert(port && port!==3308);
  let db;
  for(let attempt=0;attempt<80;attempt++) {
    try {db=await mysql.createConnection({host:"127.0.0.1",port,user:"root",password:tidb ? '' : password,connectTimeout:1000,multipleStatements:true});break;}
    catch {await delay(500);}
  }
  assert(db,"Container MySQL chưa sẵn sàng");
  t.after(()=>db.end());
  await db.query(sql);
  if (tidb) {
    await db.query(`CREATE USER 'giasu2t_app'@'%' IDENTIFIED BY '${password}'`);
    await db.query(makeTiDBGrants(source, 'giasu2t_app', 'giasu2t_final_test'));
  }
  Object.assign(process.env,{DB_ENGINE:tidb ? 'tidb' : 'mysql',DB_HOST:"127.0.0.1",DB_PORT:String(port),DB_NAME:"giasu2t_final_test",DB_USER:tidb ? 'giasu2t_app' : 'root',DB_PASSWORD:password,
    JWT_SECRET:randomBytes(48).toString("hex"),AI_MODE:"mock",FRONTEND_ORIGIN:"http://localhost:5500"});
  const {default:app}=await import("../src/app.js");
  const {pool}=await import("../src/models/database.js");
  const { checkSchemaConnection } = await import('../src/models/healthModel.js');
  await checkSchemaConnection();
  const websitePassword=randomBytes(16).toString("hex");
  const createAdmin = () => execFileSync(process.execPath, ["scripts/create-admin.js"], {
    env: { ...process.env, ADMIN_EMAIL: "admin@example.test", ADMIN_PASSWORD: websitePassword }, stdio: "pipe",
  });
  createAdmin();
  if (tidb) {
    await assert.rejects(pool.execute('UPDATE users SET failed_logins = -1 WHERE id = 1'), /chk_users_failed_logins/i);
  }
  assert.throws(createAdmin, /Command failed/);
  const server=app.listen(0,"127.0.0.1");
  await new Promise(resolve=>server.once("listening",resolve));
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await pool.end();});
  const base="http://127.0.0.1:"+server.address().port;
  assert.equal((await fetch(base+"/ready")).status,200);
  const origin = "http://localhost:5500";
  const preflight = await fetch(base + "/api/auth/login", {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type,authorization,idempotency-key" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
  assert.match(await (await fetch(base + "/")).text(), /homeTutorsHost/);
  const deniedOrigin = await fetch(base + '/api/subjects', { headers: { Origin: 'https://untrusted.example' } });
  assert.equal(deniedOrigin.headers.get('access-control-allow-origin'), null);
  const tokens={};
  async function call(method,path,who,body,expected=200,extra={}) {
    const response=await fetch(base+"/api"+path,{method,headers:{"Content-Type":"application/json",
      ...(who?{Authorization:"Bearer "+tokens[who]}:{}),...extra},body:body===undefined?undefined:JSON.stringify(body)});
    const output=await response.json();
    assert.equal(response.status,expected,method+" "+path+" "+JSON.stringify(output.error??{}));
    return output;
  }
  const post=(p,w,b,expected=200,headers)=>call("POST",p,w,b,expected,headers);
  const get=(p,w,expected=200,headers)=>call("GET",p,w,undefined,expected,headers);
  async function login(name,password=websitePassword) {
    const result=await post("/auth/login",null,{email:name+"@example.test",password});
    tokens[name]=result.data.token;
    assert(!("password_hash" in result.data.user));
  }
  await login("admin");
  for(const [name,role] of [["parent","parent"],["other","parent"],["tutor","tutor"],["otherTutor","tutor"]]) {
    await post("/admin/users","admin",{email:name+"@example.test",password:websitePassword,full_name:name,role},201);
    await login(name);
  }
  await post("/admin/users","parent",{role:"admin"},403);
  const district=(await post("/admin/districts","admin",{name:"Quận A",city:"Thành phố A"},201)).data.id;
  const ward=(await post("/admin/wards","admin",{district_id:district,name:"Phường A"},201)).data.id;
  const subject=(await post("/admin/subjects","admin",{name:"Toán"},201)).data.id;
  const student=(await post("/students","parent",{full_name:"Học sinh",grade:8,district_id:district,ward_id:ward},201)).data.id;
  await get("/students/"+student,"other",404);
  const profile={district_id:district,ward_id:ward,grade_levels:[8],teaching_modes:["home","online"],hourly_rate:"200000.00"};
  const tutor=(await call("PATCH","/tutor/profile","tutor",profile)).data.id;
  assert.equal((await get("/tutors",null)).data.length,0);
  await call("PUT","/tutor/subjects","tutor",{items:[{subject_id:subject}]});
  await call("PUT","/tutor/service-areas","tutor",{items:[{district_id:district}]});
  await call("PUT","/tutor/availability","tutor",{items:[{weekday:2,start_time:"18:00",end_time:"21:00"}]});
  await post("/admin/tutors/"+tutor+"/approve","admin",{pay_rate_per_hour:'180000.00'});
  await call("PATCH","/admin/tutors/"+tutor+"/pay-rate","admin",{pay_rate_per_hour:"180000.00"});
  const publicTutor=(await get("/tutors/"+tutor,null)).data;
  assert(!("pay_rate_per_hour" in publicTutor));
  const match=(await post("/match-requests","parent",{student_id:student,subject_id:subject,mode:"home",
    district_id:district,ward_id:ward,budget_per_hour:"250000",sessions_per_week:1,
    preferred_slots:[{weekday:2,start_time:"19:00",end_time:"20:00"}]},201)).data.id;
  const suggestions=(await post("/admin/match-requests/"+match+"/generate","admin",{},200,{"Idempotency-Key":"test-match-generation"})).data.suggestions;
  assert.equal(suggestions.length,1);
  const suggestion=suggestions[0].id;
  await post("/admin/match-suggestions/"+suggestion+"/approve","admin",{});
  await post("/match-suggestions/"+suggestion+"/select","other",{},404);
  const choose="/match-suggestions/"+suggestion+"/select";
  const choices=await Promise.all([1,2].map(()=>fetch(base+"/api"+choose,{
    method:"POST",headers:{Authorization:"Bearer "+tokens.parent},
  })));
  assert.deepEqual(choices.map(response=>response.status).sort(),[200,409]);
  await post("/match-suggestions/"+suggestion+"/confirm","tutor",{});
  const classBody={name:"Toán 8",match_suggestion_id:suggestion,price_per_session:"200000",start_date:"2024-01-01"};
  const classroom=(await post("/admin/classes","admin",classBody,201)).data.id;
  await post("/admin/classes","admin",classBody,409);
  await post("/admin/classes/"+classroom+"/activate","admin",{});
  await get("/classes/"+classroom,"otherTutor",404);
  await call("PUT","/admin/classes/"+classroom+"/schedule-rules","admin",{items:[{weekday:2,start_time:"19:00",duration_min:60}]});
  const schedule={from:"2024-01-01",to:"2024-01-21"};
  const sessions=(await post("/admin/classes/"+classroom+"/generate-sessions","admin",schedule)).data.created;
  assert.equal(sessions.length,3);
  assert.equal((await post("/admin/classes/"+classroom+"/generate-sessions","admin",schedule)).data.existing.length,3);
  const sameTutorClass=(await post("/admin/classes","admin",{name:"Trùng lịch",student_id:student,tutor_id:tutor,subject_id:subject,
    mode:"online",meeting_url:"https://example.test/meet",price_per_session:"200000",start_date:"2024-01-01"},201)).data.id;
  await post("/admin/classes/"+sameTutorClass+"/activate","admin",{});
  await call("PUT","/admin/classes/"+sameTutorClass+"/schedule-rules","admin",{items:[{weekday:2,start_time:"19:30",duration_min:60}]});
  assert.equal((await post("/admin/classes/"+sameTutorClass+"/generate-sessions","admin",schedule)).data.conflicts.length,3);
  const nextTuesday=new Date(Date.UTC(new Date().getUTCFullYear()+2,0,1));
  while(nextTuesday.getUTCDay()!==2) nextTuesday.setUTCDate(nextTuesday.getUTCDate()+1);
  const nextDay=nextTuesday.toISOString().slice(0,10);
  const futureSchedule={from:nextDay,to:nextDay};
  const overlapping=await Promise.all([classroom,sameTutorClass].map(id=>
    post("/admin/classes/"+id+"/generate-sessions","admin",futureSchedule)));
  assert.equal(overlapping.reduce((n,r)=>n+r.data.created.length,0),1);
  const winner=overlapping[0].data.created.length?classroom:sameTutorClass;
  const futureSession=overlapping.flatMap(r=>r.data.created)[0];
  const addedStart = nextDay + "T20:30:00+07:00";
  await post("/admin/classes/" + winner + "/sessions", "admin", { start_at: addedStart, duration_min: 30 }, 409);
  const nextDate = (days) => new Date(Date.parse(nextDay) + days * 86400000).toISOString().slice(0, 10);
  const addedSession = (await post("/admin/classes/" + winner + "/sessions", "admin",
    { start_at: nextDate(4) + "T20:30:00+07:00", duration_min: 30 }, 201)).data.id;
  await post("/admin/sessions/" + addedSession + "/cancel", "tutor", { reason: "Không đủ quyền" }, 403);
  await post("/admin/sessions/" + addedSession + "/cancel", "admin", { reason: "Đổi lịch demo" });
  const requestMakeup = async (sourceId, day) => {
    const request = (await post("/change-requests", "parent", {
      session_id: sourceId, type: "makeup", reason: "Đổi sang ngày khác", proposed_start_at: day + "T18:00:00+07:00",
    }, 201)).data.id;
    return (await post("/admin/change-requests/" + request + "/approve", "admin", {})).data.makeup_session_id;
  };
  const firstReplacement = await requestMakeup(addedSession, nextDate(5));
  await post("/admin/invoices", "admin", { class_id: winner, session_ids: [firstReplacement], due_date: nextDate(7) }, 201);
  await post("/admin/sessions/" + firstReplacement + "/cancel", "admin", { reason: "Dời buổi bù" });
  const nextReplacement = await requestMakeup(firstReplacement, nextDate(6));
  await post("/admin/invoices", "admin", { class_id: winner, session_ids: [nextReplacement], due_date: nextDate(7) }, 409);
  await post("/admin/invoices","admin",{class_id:winner,session_ids:[futureSession],due_date:nextDay},201);
  const absence=(await post("/change-requests","parent",{session_id:futureSession,type:"absence",reason:"Xin nghỉ"},201)).data.id;
  await post("/admin/change-requests/"+absence+"/approve","admin",{});
  const makeupDate=delta=>new Date(nextTuesday.getTime()+delta*86400000).toISOString().slice(0,10)+"T19:00:00+07:00";
  const makeupBody={session_id:futureSession,type:"makeup",reason:"Học bù",proposed_start_at:makeupDate(2)};
  const makeup=(await post("/change-requests","parent",makeupBody,201)).data.id;
  const makeupSession=(await post("/admin/change-requests/"+makeup+"/approve","admin",{})).data.makeup_session_id;
  const repeated=(await post("/change-requests","parent",{...makeupBody,proposed_start_at:makeupDate(3)},201)).data.id;
  await post("/admin/change-requests/"+repeated+"/approve","admin",{},409);
  await post("/admin/invoices","admin",{class_id:winner,session_ids:[makeupSession],due_date:nextDay},409);
  const invoiceBody={class_id:classroom,session_ids:sessions,issued_date:"2024-01-01",due_date:"2024-01-31"};
  const invoice=(await post("/admin/invoices","admin",invoiceBody,201)).data.id;
  await post("/admin/invoices","admin",invoiceBody,409);
  await get("/invoices/"+invoice,"other",404);
  const paymentPath="/admin/invoices/"+invoice+"/payments";
  const receipt={amount:"200000.00",method:"transfer",paid_at:"2024-01-10T10:00:00+07:00"};
  const key={"Idempotency-Key":"testing-receipt-001"};
  const partial=await Promise.all([post(paymentPath,"admin",receipt,201,key),post(paymentPath,"admin",receipt,201,key)]);
  assert.deepEqual(partial[0],partial[1]);
  assert.equal(partial[0].data.remaining_amount,"400000.00");
  assert.equal(partial[0].data.status,"partial");
  await post(paymentPath,"admin",{...receipt,amount:"300000"},409,key);
  const paid=(await post(paymentPath,"admin",{...receipt,amount:"400000"},201,{"Idempotency-Key":"testing-receipt-002"})).data;
  assert.equal(paid.status,"paid");
  assert.equal((await get("/invoices/"+invoice,"parent")).data.payments.length,2);
  await post("/admin/payments/"+paid.id+"/void","admin",{reason:"Đối soát sai"},200);
  assert.equal((await get("/invoices/"+invoice,"parent")).data.status,"partial");
  await post("/admin/invoices/"+invoice+"/void","admin",{reason:"Kiểm tra chặn"},409);
  const complete={attendance_status:"present",content_bullets:"Giải phương trình"};
  await post("/sessions/"+sessions[0]+"/complete","parent",complete,403);
  await post("/sessions/"+sessions[0]+"/complete","tutor",complete);
  const report=(await post("/sessions/"+sessions[0]+"/report","tutor",{bullets:"Giải phương trình",final_text:"Đạt yêu cầu"},201)).data.id;
  await get("/session-reports/"+report,"parent",404);
  assert.equal((await post("/session-reports/"+report+"/generate","tutor",{},200,{"Idempotency-Key":"report-generation"})).data.ai_mode,"mock");
  await post("/admin/session-reports/"+report+"/approve","admin",{});
  await get("/session-reports/"+report,"parent",404);
  await post("/admin/session-reports/"+report+"/send","admin",{});
  await get("/session-reports/"+report,"parent");
  await get("/session-reports/"+report,"other",404);
  await post("/reviews","parent",{student_id:student,tutor_id:tutor,session_id:sessions[0],rating:5,period_month:"2024-01-01"},201);
  await post("/reviews","parent",{student_id:student,tutor_id:tutor,rating:4,period_month:"2024-01-01"},409);
  const period=(await post("/admin/payroll-periods","admin",{period_month:"2024-01-01"},201)).data.id;
  assert.equal((await post("/admin/payroll-periods/"+period+"/calculate","admin",{})).data.added,1);
  assert.equal((await post("/admin/payroll-periods/"+period+"/calculate","admin",{})).data.added,0);
  await post("/admin/payroll-periods/"+period+"/lock","admin",{});
  const [item]=(await get("/tutor/payroll-items","tutor")).data;
  assert.equal(item.net_amount,"180000.00");
  assert.equal(item.payment_status,"pending");
  // Dashboard phải cộng tiền chờ trả, không hiển thị số lượng khoản lương thành VNĐ.
  const payrollBeforePay = item.net_amount;
  await get("/tutor/payroll-items/"+item.id,"otherTutor",404);
  await post("/admin/payroll-items/"+item.id+"/pay","admin",{payment_method:"transfer"},400);
  await post("/admin/payroll-items/"+item.id+"/pay","admin",{payment_method:"transfer",payment_reference:"test-paid"});
  await call("PATCH","/admin/payroll-items/"+item.id,"admin",{adjustments:"0"},409);
  const guest=(await post("/chat-sessions",null,{},201)).data;
  const guestHeaders={"X-Guest-Token":guest.guest_token,"Idempotency-Key":"test-guest-message"};
  await get("/chat-sessions/"+guest.id+"/messages",null,404,{"X-Guest-Token":"f".repeat(64)});
  await post("/chat-sessions/"+guest.id+"/messages",null,{content:"x".repeat(501)},400,guestHeaders);
  assert.equal((await post("/chat-sessions/"+guest.id+"/messages",null,{content:"Tư vấn học Toán"},201,guestHeaders)).data.ai_mode,"mock");
  await post("/chat-sessions/"+guest.id+"/messages",null,{content:"Tư vấn học Toán"},409,guestHeaders);
  process.env.AI_MODE="live";
  delete process.env.AI_API_KEY;
  await post("/chat-sessions/"+guest.id+"/messages",null,{content:"Hỏi AI"},
    503,{...guestHeaders,"Idempotency-Key":"test-live-unavailable"});
  process.env.AI_MODE="mock";
  await post("/leads",null,{name:"Khách thử nghiệm",phone:"0900000000"},201);
  await post("/admin/alert-contacts","admin",{student_id:student,risk_score:42},201);
  await post("/auth/logout","other",{});
  await get("/auth/me","other",401);

  // Service frontend gọi HTTP thật và đọc dữ liệu từ MySQL của container.
  const localValues = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key) => localValues.get(key) ?? null,
    setItem: (key, value) => localValues.set(key, value),
    removeItem: (key) => localValues.delete(key),
  } });
  globalThis.location = { origin: base };
  const { authService: frontendAuth } = await import("../../frontend/assets/js/services/auth.service.js");
  const { publicService } = await import("../../frontend/assets/js/services/public.service.js");
  const { parentService } = await import("../../frontend/assets/js/services/parent.service.js");
  const { tutorService } = await import("../../frontend/assets/js/services/tutor.service.js");
  const { adminService } = await import("../../frontend/assets/js/services/admin.service.js");
  const { updateAccountProfile, getMyNotifications, changePassword } =
    await import("../../frontend/assets/js/services/shared.service.js");
  const tutors = await publicService.getPublicTutors({ wardId: ward, districtId: district, subjectId: subject });
  assert.equal(tutors.data[0].subjects[0].name, "Toán");
  assert(!(Object.hasOwn(tutors.data[0], "email")));
  const tutorPage = await publicService.getPublicTutorById(tutor);
  assert.equal(tutorPage.data.availability.length, 1);
  await frontendAuth.login({ email: "parent@example.test", password: websitePassword });
  assert.equal((await frontendAuth.refreshUser()).role, "parent");
  assert.equal((await updateAccountProfile({ full_name: "Phụ huynh demo", phone: "0900000000" })).full_name, "Phụ huynh demo");
  assert((await parentService.getClassesAndSessions()).data.classes.some((row) =>
    row.sessions.some((session) => session.report?.id === report)));
  assert((await parentService.getMyInvoices()).data.some((row) => row.id === invoice));
  assert.equal((await parentService.getReviewData()).data.reviews.length, 1);
  assert((await getMyNotifications()).items.some((row) => row.type === "report"));
  assert.deepEqual((await get("/reviews", "otherTutor", 403)).error.code, "FORBIDDEN");
  const updatedPassword = randomBytes(16).toString("hex");
  await changePassword({ currentPassword: websitePassword, newPassword: updatedPassword, confirmPassword: updatedPassword });
  assert.equal(frontendAuth.getSession(), null);
  await get("/auth/me", "parent", 401);
  await frontendAuth.login({ email: "parent@example.test", password: updatedPassword });
  await frontendAuth.logout();
  await frontendAuth.login({ email: "tutor@example.test", password: websitePassword });
  assert.equal((await tutorService.getProfileData()).data.subjectIds[0], subject);
  await tutorService.updateProfile({ ...profile, full_name: "Gia sư demo", phone: "0900000001", subjectIds: [subject], years_experience: 2 });
  assert.equal((await frontendAuth.refreshUser()).full_name, "Gia sư demo");
  assert.equal((await tutorService.getMyPayroll()).data[0].payment_status, "paid");
  await frontendAuth.logout();
  await frontendAuth.login({ email: "admin@example.test", password: websitePassword });
  assert((await adminService.getPayrollData()).data.items.length > 0);
  assert.equal((await adminService.getDashboardStats()).data.pendingPayroll, '0.00');
  assert((await adminService.getAlertsAndLogsData()).data.auditLogs.length > 0);
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    const response = await realFetch(...args);
    if (String(args[0]).endsWith("/payments") && args[1]?.method === "POST") throw new TypeError("Response lost");
    return response;
  };
  const extraPayment = { amount: "1000.00", method: "cash", note: "" };
  try {
    await assert.rejects(adminService.recordPayment(invoice, extraPayment), { code: "NETWORK_ERROR" });
  } finally {
    globalThis.fetch = realFetch;
  }
  const retried = await adminService.recordPayment(invoice, extraPayment);
  assert.equal(retried.data.remaining_amount, "399000.00");
  assert.equal((await get("/invoices/" + invoice, "admin")).data.payments.filter((row) => row.amount === "1000.00").length, 1);
  await frontendAuth.logout();

  const signup = {
    email: "signup-parent@example.test", password: websitePassword, full_name: "Phụ huynh tự đăng ký",
  };
  await post("/auth/register", null, { ...signup, role: "admin" }, 400);
  assert.equal((await frontendAuth.register({ ...signup, role: "parent" })).data.role, "parent");
  const duplicate = await post("/auth/register", null, { ...signup, email: signup.email.toUpperCase(), role: "parent" }, 409);
  assert.equal(duplicate.error.code, "EMAIL_IN_USE");
  await frontendAuth.login({ email: signup.email, password: websitePassword });
  assert.equal((await frontendAuth.refreshUser()).role, "parent");
  await frontendAuth.logout();

  const tutorSignup = {
    ...signup, email: "signup-tutor@example.test", role: "tutor", phone: "0900000002",
    tutor_profile: { ...profile, subject_ids: [subject] },
  };
  await post("/auth/register", null, {
    ...tutorSignup, tutor_profile: { ...tutorSignup.tutor_profile, subject_ids: ["9223372036854775807"] },
  }, 404);
  await post("/auth/login", null, { email: tutorSignup.email, password: websitePassword }, 401);
  const registeredTutor = (await frontendAuth.register(tutorSignup)).data;
  assert.equal(registeredTutor.tutor_status, "pending");
  await login("signup-tutor");
  const pendingTutor = (await get("/tutor/profile", "signup-tutor")).data;
  assert.equal(pendingTutor.status, "pending");
  assert.equal((await get("/tutor/subjects", "signup-tutor")).data[0].subject_id, subject);
  await get("/tutors/" + pendingTutor.id, null, 404);
  const reviewPath = '/admin/tutors/' + pendingTutor.id;
  await post(reviewPath + '/approve', 'admin', {}, 400);
  await post(reviewPath + '/approve', 'admin', { pay_rate_per_hour: '0' }, 400);
  await post(reviewPath + '/reject', 'admin', { rejection_reason: ' ' }, 400);
  await post(reviewPath + '/reject', 'admin', { rejection_reason: 'Cần bổ sung giới thiệu' });
  await post(reviewPath + '/reject', 'admin', { rejection_reason: 'Cần bổ sung giới thiệu' });
  assert.equal((await get('/notifications', 'signup-tutor')).data.filter(row => row.type === 'tutor_review').length, 1);
  await call('PATCH', '/tutor/profile', 'signup-tutor', { bio: 'Đã bổ sung giới thiệu' });
  await post('/tutor/profile/resubmit', 'signup-tutor', {});
  assert.equal((await get('/tutor/profile', 'signup-tutor')).data.status, 'pending');
  await call('PATCH', reviewPath + '/pay-rate', 'admin', { pay_rate_per_hour: '100000' });
  await Promise.all([post(reviewPath + '/approve', 'admin', {}), post(reviewPath + '/approve', 'admin', {})]);
  assert.equal((await get('/notifications', 'signup-tutor')).data.filter(row => row.type === 'tutor_review').length, 2);
  await get("/tutors/" + pendingTutor.id, null);

  const importAddresses = () => execFileSync(process.execPath, ["scripts/seed-address-catalog.js"], {
    env: process.env,
  });
  importAddresses();
  const districts = (await get("/districts?scope=selection", null)).data;
  const newWardList = (await get("/wards?scope=selection&page_size=100", null)).data;
  assert.equal(districts.length, 2);
  assert.equal(newWardList.length, 28);
  const oldHaDong = districts.find((row) => row.name === "Quận Hà Đông (cũ)");
  const oldThanhXuan = districts.find((row) => row.name === "Quận Thanh Xuân (cũ)");
  const haDongWards = (await get("/wards?scope=selection&district_id=" + oldHaDong.id, null)).data;
  const thanhXuanWards = (await get("/wards?scope=selection&district_id=" + oldThanhXuan.id, null)).data;
  assert.equal(haDongWards.length, 17);
  assert.equal(thanhXuanWards.length, 11);
  assert(newWardList.every((row) => row.name.startsWith("Phường ")));

  importAddresses();
  assert.deepEqual((await get("/districts?scope=selection", null)).data, districts);
  assert.deepEqual((await get("/wards?scope=selection&page_size=100", null)).data, newWardList);
  assert((await get("/districts", null)).data.some((row) => row.id === district && !row.selectable));
  assert((await get("/wards", null)).data.some((row) => row.id === ward && !row.selectable));
  await login("parent", updatedPassword);
  await call("PATCH", "/students/" + student, "parent", { full_name: "Học sinh lưu địa chỉ cũ" });
  const oldAddress = (await get("/students/" + student, "parent")).data;
  assert.equal(oldAddress.district_id, district);
  assert.equal(oldAddress.ward_id, ward);
  const newAddress = { district_id: oldHaDong.id, ward_id: haDongWards[0].id };
  await call("PATCH", "/students/" + student, "parent", { ...newAddress, ward_id: thanhXuanWards[0].id }, 400);
  await call("PATCH", "/students/" + student, "parent", newAddress);
  const savedAddress = (await get("/students/" + student, "parent")).data;
  assert.equal(savedAddress.district_id, newAddress.district_id);
  assert.equal(savedAddress.ward_id, newAddress.ward_id);
  const newRequest = {
    student_id: student, subject_id: subject, mode: "home", preferred_slots: [],
    sessions_per_week: 1, budget_per_hour: "250000", ...newAddress,
  };
  await post("/match-requests", "parent", { ...newRequest, ward_id: thanhXuanWards[0].id }, 400);
  const createdRequest = (await post("/match-requests", "parent", newRequest, 201)).data.id;
  assert.equal((await get("/match-requests/" + createdRequest, "parent")).data.ward_id, newAddress.ward_id);
  await call("PUT", "/tutor/service-areas", "signup-tutor", {
    items: [{ district_id: oldHaDong.id, ward_id: thanhXuanWards[0].id }],
  }, 400);
  await call("PUT", "/tutor/service-areas", "signup-tutor", { items: [{ district_id: oldHaDong.id, ward_id: null }] });
  assert.deepEqual((await get("/tutor/service-areas", "signup-tutor")).data, [{ district_id: oldHaDong.id, ward_id: null }]);

  // Mở khóa tài khoản không được làm token đã cấp trước khi khóa sống lại.
  const signupActor = (await get('/auth/me', 'signup-tutor')).data;
  await call('PATCH', '/admin/users/' + signupActor.id, 'admin', { status: 'locked', must_change_password: false });
  await get('/auth/me', 'signup-tutor', 401);
  await post(reviewPath + '/reject', 'admin', { rejection_reason: 'Cần kiểm tra lại hồ sơ' });
  await post(reviewPath + '/approve', 'admin', {});
  const [[stillLocked]] = await db.query('SELECT status FROM giasu2t_final_test.users WHERE id = ?', [signupActor.id]);
  assert.equal(stillLocked.status, 'locked');
  await call('PATCH', '/admin/users/' + signupActor.id, 'admin', { status: 'active', must_change_password: false });
  await get('/auth/me', 'signup-tutor', 401);
  await login('signup-tutor');
  await get('/auth/me', 'signup-tutor');

  // Hai gói chồng khoảng khối lớp phải được kiểm tra tuần tự, dù UNIQUE không trùng toàn bộ.
  const planBody = { name: 'Gói test', grade_from: 6, grade_to: 8, mode: 'home', kind: 'package', sessions_count: 2, price: '300001' };
  const planResponses = await Promise.all([planBody, { ...planBody, grade_from: 7, grade_to: 9 }].map(body =>
    fetch(base + '/api/admin/tuition-plans', { method: 'POST', headers: {
      'Content-Type': 'application/json', Authorization: 'Bearer ' + tokens.admin,
    }, body: JSON.stringify(body) })));
  assert.deepEqual(planResponses.map(response => response.status).sort(), [201, 409]);
  const savedPlan = (await planResponses.find(response => response.status === 201).json()).data.id;
  const packageClass = (await post('/admin/classes', 'admin', {
    name: 'Test học phí gói', student_id: student, tutor_id: tutor, subject_id: subject,
    mode: 'home', tuition_plan_id: savedPlan, price_per_session: '1', start_date: '2024-02-01',
  }, 201)).data.id;
  assert.equal((await get('/classes/' + packageClass, 'admin')).data.price_per_session, '150000.50');
  await post('/admin/classes/' + packageClass + '/activate', 'admin', {});
  const packageSessions = [];
  for (const day of ['2024-02-01', '2024-02-02']) {
    packageSessions.push((await post('/admin/classes/' + packageClass + '/sessions', 'admin', {
      start_at: day + 'T17:00:00+07:00', duration_min: 60,
    }, 201)).data.id);
  }
  await post('/admin/invoices', 'admin', { class_id: packageClass, session_ids: packageSessions.slice(0, 1), due_date: nextDay }, 409);
  const packageInvoice = (await post('/admin/invoices', 'admin', {
    class_id: packageClass, session_ids: packageSessions, due_date: nextDay, amount: '1', status: 'paid',
  }, 201)).data;
  assert.equal(packageInvoice.amount, '300001.00');
  assert.equal(packageInvoice.status, 'unpaid');
  const [plan] = (await get('/admin/tuition-plans', 'admin')).data.filter(row => row.id === savedPlan);
  await call('PUT', '/admin/tuition-plans/' + savedPlan, 'admin', { ...plan, price: '1', active: true }, 409);
  await frontendAuth.login({ email: 'tutor@example.test', password: websitePassword });
  await tutorService.markAttendance(packageSessions[0], { ...complete, attendance_note: '' });
  const reportWithoutFinal = await tutorService.saveSessionReport(packageSessions[0], { bullets: 'Ôn tập kiến thức', final_text: '' });
  assert.equal((await get('/session-reports/' + reportWithoutFinal.data.id, 'admin')).data.final_text, null);
  await frontendAuth.logout();
  const newPeriod = (await post('/admin/payroll-periods', 'admin', { period_month: '2024-02-01' }, 201)).data.id;
  await post('/admin/payroll-periods/' + newPeriod + '/calculate', 'admin', {});
  await frontendAuth.login({ email: 'admin@example.test', password: websitePassword });
  assert.equal((await adminService.getDashboardStats()).data.pendingPayroll, '180000.00');
  const classesForForm = (await adminService.getClassesData()).data;
  assert(classesForForm.tuitionPlans.some(plan => plan.id === savedPlan));
  const invoicesForForm = (await adminService.getInvoicesData()).data;
  assert(invoicesForForm.invoices.find(row => row.id === packageInvoice.id).study_months.includes('2024-02'));
  await frontendAuth.logout();
  await post('/admin/invoices/' + packageInvoice.id + '/payments', 'admin', {
    amount: '300002', method: 'cash', paid_at: '2024-02-03T10:00:00+07:00',
  }, 409, { 'Idempotency-Key': 'test-overpayment' });

  await call('PATCH', '/session-reports/' + report, 'otherTutor', { final_text: 'Không được sửa' }, 404);
  const parentNotice = (await get('/notifications', 'parent')).data[0];
  await post('/notifications/' + parentNotice.id + '/read', 'otherTutor', {}, 404);
  await post('/admin/payroll-items/' + item.id + '/pay', 'admin', { payment_method: 'cash', payment_reference: 'duplicate' }, 409);

  const devSql=source.replace(/^CREATE DATABASE IF NOT EXISTS giasu2t\b/m,"CREATE DATABASE IF NOT EXISTS giasu2t_dev")
    .replace(/^USE giasu2t;/m,"USE giasu2t_dev;");
  await db.query(devSql);
  if (tidb) await db.query(makeTiDBGrants(source, 'giasu2t_app', 'giasu2t_dev'));
  const seedEnv = { ...process.env, DB_NAME: 'giasu2t_dev', SEED_PASSWORD: websitePassword, ADMIN_EMAIL: 'demo-admin@example.test', ADMIN_PASSWORD: websitePassword };
  execFileSync(process.execPath, ['scripts/create-admin.js'], { env: seedEnv, stdio: 'pipe' });
  execFileSync(process.execPath, ['scripts/seed-address-catalog.js'], { env: seedEnv, stdio: 'pipe' });
  const seedDemo = () => execFileSync(process.execPath, ['scripts/seed-demo.js'], { env: seedEnv, encoding: 'utf8', stdio: 'pipe' });
  seedDemo();
  assert.match(seedDemo(), /"already_seeded": true/);
  const [[seeded]]=await db.query("SELECT COUNT(*) total FROM giasu2t_dev.users");
  assert.equal(seeded.total,5);
  const [[demoCounts]] = await db.query(`SELECT
    (SELECT COUNT(*) FROM giasu2t_dev.classes) AS classes,
    (SELECT COUNT(*) FROM giasu2t_dev.invoices) AS invoices,
    (SELECT COUNT(*) FROM giasu2t_dev.payroll_items) AS payroll`);
  assert.deepEqual(demoCounts, { classes: 2, invoices: 4, payroll: 2 });
  assert.equal(payrollBeforePay, '180000.00');
  const auditResult = execFileSync(process.execPath, ['scripts/audit-database.js'], { env: seedEnv, encoding: 'utf8', stdio: 'pipe' });
  assert.deepEqual(JSON.parse(auditResult).schemaIssues, []);
});
