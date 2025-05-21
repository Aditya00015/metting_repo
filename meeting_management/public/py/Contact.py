import frappe

def update_linked_docs(doc, method):
    # Get all linked Meeting records
    linked_meeting_docs = frappe.get_list("Meeting", filters={"contact_person": doc.name}, pluck="name")
    for name in linked_meeting_docs:
        frappe.db.set_value("Meeting", name, {
            "contact":doc.first_name,
            "email_id": doc.email_id,
            "mobile_no": doc.mobile_no
        })

    # Get all linked Meeting Schedule records
    linked_schedule_docs = frappe.get_list("Meeting Schedule", filters={"contact": doc.name}, pluck="name")
    for name in linked_schedule_docs:
        frappe.db.set_value("Meeting Schedule", name, {
            "contact_person_name":doc.first_name,
            "email_id": doc.email_id,
            "mobile_no": doc.mobile_no
        })

    # Get all linked Pre Meeting records
    linked_pre_meeting_docs = frappe.get_list("Pre Meeting", filters={"contact": doc.name}, pluck="name")
    for name in linked_pre_meeting_docs:
        frappe.db.set_value("Pre Meeting", name, {
            "contact_person_name":doc.first_name,
            "email_id": doc.email_id,
            "mobile_no": doc.mobile_no
        })
