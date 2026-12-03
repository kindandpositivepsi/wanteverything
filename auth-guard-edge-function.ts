// Разместите этот файл как: supabase/functions/auth-guard/index.ts
// Секреты в Supabase Dashboard -> Edge Functions -> Secrets:
//   RESEND_API_KEY = ваш ключ от Resend (resend.com)
//   ALERT_FROM_EMAIL = "Мой Бюджет <security@ваш-домен.com>"
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const corsHeaders = {
"Access-Control-Allow-Origin": "*",
"Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const MAX_ATTEMPTS = 3;
const LOCK_MINUTES = 15;
serve(async (req) => {
if (req.method === "OPTIONS") {
return new Response("ok", { headers: corsHeaders });
}
try {
const { action, email } = await req.json();
const cleanEmail = String(email || "").trim().toLowerCase();
if (!cleanEmail || !cleanEmail.includes("@")) {
return new Response(JSON.stringify({ error: "Некорректный email" }), {
status: 400,
headers: { ...corsHeaders, "Content-Type": "application/json" },
});
}
const supabaseAdmin = createClient(
Deno.env.get("SUPABASE_URL") ?? "",
Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
);
const { data: row } = await supabaseAdmin
.from("login_security_attempts")
.select("*")
.eq("email", cleanEmail)
.maybeSingle();
const now = new Date();
if (action === "check") {
if (row?.locked_until && new Date(row.locked_until) > now) {
const secondsLeft = Math.ceil((new Date(row.locked_until).getTime() - now.getTime()) / 1000);
return new Response(JSON.stringify({ allowed: false, secondsLeft, attempts: row.failed_count }), {
status: 200,
headers: { ...corsHeaders, "Content-Type": "application/json" },
});
}
return new Response(JSON.stringify({ allowed: true, attempts: row?.failed_count ?? 0 }), {
status: 200,
headers: { ...corsHeaders, "Content-Type": "application/json" },
});
}
if (action === "reset") {
await supabaseAdmin
.from("login_security_attempts")
.upsert({
email: cleanEmail,
failed_count: 0,
locked_until: null,
updated_at: now.toISOString(),
});
return new Response(JSON.stringify({ ok: true }), {
status: 200,
headers: { ...corsHeaders, "Content-Type": "application/json" },
});
}
if (action === "fail") {
const currentFails = (row?.locked_until && new Date(row.locked_until) <= now)
? 1
: (row?.failed_count ?? 0) + 1;
const isLocked = currentFails >= MAX_ATTEMPTS;
const lockedUntil = isLocked
? new Date(now.getTime() + LOCK_MINUTES * 60 * 1000).toISOString()
: null;
let alertSent = false;
const resendKey = Deno.env.get("RESEND_API_KEY");
const fromEmail = Deno.env.get("ALERT_FROM_EMAIL") || "Security onboarding@resend.dev";
if (currentFails === MAX_ATTEMPTS && resendKey) {
const ip = req.headers.get("x-forwarded-for") || "неизвестный IP";
const ua = req.headers.get("user-agent") || "неизвестное устройство";
const mailRes = await fetch("https://api.resend.com/emails", {
method: "POST",
headers: {
"Authorization": ⁠Bearer ${resendKey}⁠,
"Content-Type": "application/json",
},
body: JSON.stringify({
from: fromEmail,
to: [cleanEmail],
subject: "⚠️ Попытка подбора пароля в вашем аккаунте «Мой бюджет»",
html: ⁠<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:20px;border:1px solid #eee;border-radius:12px"> <h2 style="color:#e34d59;margin-top:0">Обнаружены неудачные попытки входа</h2> <p>Кто-то <b>${MAX_ATTEMPTS} раза подряд</b> ввёл неверный пароль для аккаунта <b>${cleanEmail}</b>.</p> <p>В целях безопасности вход по паролю для этого адреса временно заблокирован на <b>${LOCK_MINUTES} минут</b>.</p> <p style="font-size:13px;color:#666">Время (UTC): ${now.toISOString()}<br>IP: ${ip}<br>Устройство: ${ua}</p> <p style="font-size:13px;color:#666">Если это были не вы, рекомендуем сменить пароль после разблокировки.</p> </div>⁠,
}),
});
alertSent = mailRes.ok;
}
await supabaseAdmin
.from("login_security_attempts")
.upsert({
email: cleanEmail,
failed_count: currentFails,
locked_until: lockedUntil,
last_alert_sent_at: alertSent ? now.toISOString() : (row?.last_alert_sent_at ?? null),
updated_at: now.toISOString(),
});
return new Response(
JSON.stringify({
allowed: !isLocked,
attempts: currentFails,
maxAttempts: MAX_ATTEMPTS,
secondsLeft: isLocked ? LOCK_MINUTES * 60 : 0,
alertSent,
}),
{ status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
);
}
return new Response(JSON.stringify({ error: "Unknown action" }), {
status: 400,
headers: { ...corsHeaders, "Content-Type": "application/json" },
});
} catch (err) {
return new Response(JSON.stringify({ error: String(err) }), {
status: 500,
headers: { ...corsHeaders, "Content-Type": "application/json" },
});
}
});