import { Controller, HttpCode, Inject, UseGuards, Get, Post, Delete, Patch } from "@nestjs/common";
import { StaffService } from "./staff.service";
import { RequestInput } from "../../core/http/endpoint-input";
import { staffInputs, type StaffInput } from "./staff.dto";

import { SessionGuard, RolesGuard, AllowedRoles } from "../../core/auth/access.guards";
import { EndpointRateGuard, RateLimit } from "../../core/http/endpoint-rate.guard";

@Controller("api/staff")
export class StaffController {
  constructor(@Inject(StaffService) private readonly service: StaffService) { }
  @Patch(':staffId/active')
  @UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
  @AllowedRoles('admin')
  @RateLimit('staff-active',20,60000,true)
  setActive(@RequestInput(staffInputs.setActive) input: StaffInput<'setActive'>) { return this.service.setActive(input); }

  @Delete(":staffId")
  @UseGuards(SessionGuard, RolesGuard)
  @AllowedRoles("admin")
  deleteByStaffId(@RequestInput(staffInputs.deleteByStaffId) input: StaffInput<"deleteByStaffId">) {
    return this.service.deleteByStaffId(input);
  }

  @Get("me")
  @UseGuards(SessionGuard)
  @HttpCode(200)
  getMe(@RequestInput(staffInputs.getMe) input: StaffInput<"getMe">) {
    return this.service.getMe(input);
  }

  @Post("invite")
  @UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
  @RateLimit("staff-invite", 20, 3600000, true)
  @AllowedRoles("admin")
  @HttpCode(200)
  postInvite(@RequestInput(staffInputs.postInvite) input: StaffInput<"postInvite">) {
    return this.service.postInvite(input);
  }

  @Get("")
  @UseGuards(SessionGuard, RolesGuard)
  @AllowedRoles("admin")
  @HttpCode(200)
  get(@RequestInput(staffInputs.get) input: StaffInput<"get">) {
    return this.service.get(input);
  }

  @Post("presence")
  @UseGuards(SessionGuard, RolesGuard)
  @AllowedRoles("staff", "admin")
  @HttpCode(200)
  postPresence(@RequestInput(staffInputs.postPresence) input: StaffInput<"postPresence">) {
    return this.service.postPresence(input);
  }

  @Post(":staffId/resend-activation")
  @UseGuards(SessionGuard, RolesGuard, EndpointRateGuard)
  @RateLimit("staff-resend", 10, 3600000, true)
  @AllowedRoles("admin")
  @HttpCode(200)
  postByStaffIdResendActivation(@RequestInput(staffInputs.postByStaffIdResendActivation) input: StaffInput<"postByStaffIdResendActivation">) {
    return this.service.postByStaffIdResendActivation(input);
  }
}
