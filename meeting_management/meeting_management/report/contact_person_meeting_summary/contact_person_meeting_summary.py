# Copyright (c) 2025, Finbyz Tech PVT LTD and contributors
# For license information, please see license.txt

import frappe


def execute(filters=None):
    columns = [
        {
            "label": "Meeting Id",
            "fieldname": "name",
            "fieldtype": "Link",
            "options": "Meeting",
            "width": 200,
        },
        {
            "label": "Meeting From Time",
            "fieldname": "meeting_from",
            "fieldtype": "Datetime",
            "width": 200,
        },
        {
            "label": "Meeting To Time",
            "fieldname": "meeting_to",
            "fieldtype": "Datetime",
            "width": 200,
        },
        {
            "label": "Contact Person",
            "fieldname": "contact_person",
            "fieldtype": "Link",
            "options": "Contact",
            "width": 200,
        },
        {
            "label": "Status",
            "fieldname": "workflow_state",
            "fieldtype": "Data",
            "width": 200,
        },
        {
            "label": "Mobile No",
            "fieldname": "mobile_no",
            "fieldtype": "Data",
            "width": 200,
        },
        {
            "label": "Email Address",
            "fieldname": "email_id",
            "fieldtype": "Data",
            "width": 200,
        },
        {
            "label": "Meeting Arranged By",
            "fieldname": "meeting_arranged_by",
            "fieldtype": "Link",
            "options": "User",
            "width": 200,
        },
    ]

    conditions = {}
    if filters.get("from_date"):
        from_datetime = f"{filters['from_date']} 00:00:00"
        conditions["meeting_from"] = [">=", from_datetime]
    if filters.get("to_date"):
        to_datetime = f"{filters['to_date']} 23:59:59"
        conditions["meeting_to"] = ["<=", to_datetime]
    if filters.get("contact_person"):
        conditions["contact_person"] = filters["contact_person"]
    if filters.get("meeting_arranged_by"):
        conditions["meeting_arranged_by"] = filters["meeting_arranged_by"]
    if filters.get("workflow_state"):
        conditions["workflow_state"] = filters["workflow_state"]

    meetings = frappe.get_all(
        "Meeting",
        fields=[
            "name",
            "meeting_from",
            "meeting_to",
            "workflow_state",
            "contact_person",
            "mobile_no",
            "email_id",
            "meeting_arranged_by",
        ],
        filters=conditions,
        order_by="meeting_from DESC",
    )
        # Add a row with the total count of meetings at the end
    total_row = {
        "name": "Total Count",
        "meeting_from": "",
        "meeting_to": "",
        "workflow_state": "",
        "contact_person": f"<b>Total: {len(meetings)}</b>",
        "mobile_no": "",
        "email_id": "",
        "meeting_arranged_by": ""  # Display the total count in the "Meeting Arranged By" column
    }
    meetings.append(total_row)


    return columns, meetings
