import frappe

def update_linked_docs(doc, method):
    previous = doc.get_doc_before_save()

    # Check if the important fields have changed
    fields_to_check = ["first_name", "email_id", "mobile_no"]
    changed = any(doc.get(field) != previous.get(field) for field in fields_to_check) if previous else True

    if not changed:
        return  # No changes to relevant fields, so exit early

    # --- Meeting ---
    linked_meeting_docs = frappe.get_list("Meeting", filters={"contact_person": doc.name}, pluck="name") or []
    if linked_meeting_docs:
        for name in linked_meeting_docs:
            frappe.db.set_value("Meeting", name, {
                "contact": doc.first_name,
                "email_id": doc.email_id,
                "mobile_no": doc.mobile_no
            })

    # --- Meeting Schedule ---
    linked_schedule_docs = frappe.get_list("Meeting Schedule", filters={"contact": doc.name}, pluck="name") or []
    if linked_schedule_docs:
        for name in linked_schedule_docs:
            frappe.db.set_value("Meeting Schedule", name, {
                "contact_person_name": doc.first_name,
                "email_id": doc.email_id,
                "mobile_no": doc.mobile_no
            })

    # --- Pre Meeting ---
    linked_pre_meeting_docs = frappe.get_list("Pre Meeting", filters={"contact": doc.name}, pluck="name") or []
    if linked_pre_meeting_docs:
        for name in linked_pre_meeting_docs:
            frappe.db.set_value("Pre Meeting", name, {
                "contact_person_name": doc.first_name,
                "email_id": doc.email_id,
                "mobile_no": doc.mobile_no
            })
