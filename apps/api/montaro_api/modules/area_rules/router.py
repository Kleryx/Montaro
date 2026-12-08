"""`GET /trails/{slug}/area-rules` and the editors' `/admin/areas/{id}/rules`."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request

from montaro_api.core.audit import record_audit
from montaro_api.core.db import Database, get_db
from montaro_api.modules.alerts.service import Editor, get_editor
from montaro_api.modules.area_rules import service
from montaro_api.modules.area_rules.schema import AREA_RULES
from montaro_api.modules.area_rules.schemas import (
    AreaRulesOut,
    EditableAreas,
    RulesIn,
    TrailAreaRules,
)
from montaro_api.modules.trails.service import get_active_trail_by_slug

router = APIRouter(tags=["area_rules"])

Db = Annotated[Database, Depends(get_db)]
EditorDep = Annotated[Editor, Depends(get_editor)]


@router.get("/trails/{slug}/area-rules", response_model=TrailAreaRules)
async def trail_area_rules(slug: str, db: Db) -> TrailAreaRules:
    """The rules of the protected areas the trail crosses; unfilled rules are `unknown`."""
    trail = await get_active_trail_by_slug(db, slug)
    return TrailAreaRules(items=await service.rules_for_trail(db, trail["_id"]))


@router.get("/admin/area-rules/areas", response_model=EditableAreas)
async def editable_areas(db: Db, editor: EditorDep) -> EditableAreas:
    return EditableAreas(items=await service.editable_areas(db, editor))


@router.get("/admin/areas/{area_id}/rules", response_model=AreaRulesOut)
async def get_rules(area_id: uuid.UUID, db: Db, editor: EditorDep) -> AreaRulesOut:
    service.ensure_may_edit(editor, area_id)
    area = await service.get_protected_area(db, area_id)
    doc = await db[AREA_RULES].find_one({"_id": area_id})
    return AreaRulesOut(area_id=area_id, name=area["name"], rules=service.to_rules(doc))


@router.put("/admin/areas/{area_id}/rules", response_model=AreaRulesOut)
async def put_rules(
    area_id: uuid.UUID, payload: RulesIn, request: Request, db: Db, editor: EditorDep
) -> AreaRulesOut:
    service.ensure_may_edit(editor, area_id)
    area = await service.get_protected_area(db, area_id)
    doc, before = await service.save_rules(db, area_id, payload, editor.user.id)
    ip = request.client.host if request.client else None
    await record_audit(
        db, editor.user.id, "area_rules.update", "area", str(area_id),
        service.audit_view(before), service.audit_view(doc), ip,
    )  # fmt: skip
    return AreaRulesOut(area_id=area_id, name=area["name"], rules=service.to_rules(doc))
