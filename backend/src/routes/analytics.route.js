import { Router } from "express";
import { z } from "zod";
import * as service from "../services/analytics.service.js";
import { validateId } from "../validators/accountValidation.validator.js";
import Account from "../models/account.model.js";


const none = z.object({}).strict();
const report = none.extend({
  month: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).default("INR"),
});
const paging = none.extend({
  limit: z.coerce.number().int().min(1).max(100).default(5),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
});

function endpoint(schema, run, single=false) {
  return async (req,res,next) => {
    try {
      if (!req.user?.id) return res.status(401).json({success:false,message:"Login required"});
      const result = schema.safeParse(req.query);
      if (!result.success) return res.status(400).json({success:false,errors:result.error.issues});
      const query = result.data;
      if (query.currency && !query.month) {
        query.month = new Date(Date.now()+330*60000).toISOString().slice(0,7);
      }
      const rows = await run({ ...query, uid:req.user.id, aid:req.params.id ?? null });
      if (!rows || (single && !rows.length)) {
        return res.status(404).json({success:false,message:"Account not found"});
      }
      return res.json({success:true,...query,data:single ? rows[0] : rows});
    } catch (err) { next(err); }
  };
}

export default function analyticsRoutes(authMiddleware) {
  const router = Router();
  router.get("/accounts/balances", authMiddleware, endpoint(none, p=>service.combined(p.uid)));
  router.get("/accounts/:id/balance", authMiddleware, validateId, endpoint(none,p=>service.accountBalances(p.uid,p.aid),true));
  router.get("/accounts/:id/transactions", authMiddleware, validateId, endpoint(paging,async p=>{
    const account = await Account.findOne({where:{id:p.aid,userId:p.uid},attributes:["id"]});
    return account ? service.history(p) : null;
  }));
  router.get("/dashboard/summary", authMiddleware, endpoint(report,service.summary,true));
  router.get("/dashboard/recent", authMiddleware, endpoint(paging,service.history));
  router.get("/analytics/categories", authMiddleware, endpoint(report,service.categories));
  router.get("/analytics/merchants", authMiddleware, endpoint(report,service.merchants));
  router.get("/analytics/comparison", authMiddleware, endpoint(report,service.comparison));
  router.get("/analytics/trends", authMiddleware, endpoint(report.extend({
    unit:z.enum(["day","week","month","year"]).default("month"),
  }),service.trends));
  router.use((err,req,res,next)=>{
    if (res.headersSent) return next(err);
    console.error("Analytics failure",err.original?.message ?? err.message);
    res.status(500).json({success:false,message:"Could not load report"});
  });
  return router;
}
