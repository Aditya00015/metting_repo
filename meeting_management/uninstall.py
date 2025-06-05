import frappe

def remove_custom_records():
    # Delete Roles
    frappe.db.delete("Role", {"role_name": ["in", [
        "Pre Meeting User", "Meeting User", "Meeting Manager", "Content Writer", "Meeting User ERP"
    ]]})

    # Delete Workspace
    frappe.db.delete("Workspace", {"title": "Meeting Management"})

    # Delete Workflows
    frappe.db.delete("Workflow", {"workflow_name": ["in", ["Meeting Approval", "Meeting Schedule"]]})

    # Delete Workflow States and Actions (optional)
    frappe.db.delete("Workflow State", {"workflow_state_name": ["like", "Meeting%"]})
    frappe.db.delete("Workflow Action Master", {"workflow_action_name": ["like", "Meeting%"]})

    # Delete Custom DocPerm
    frappe.db.delete("Custom DocPerm", {"role": ["in", [
        "Pre Meeting User", "Meeting User", "Meeting Manager", "Content Writer", "Meeting User ERP"
    ]]})

    # Delete Drive Team and Files
    frappe.db.delete("Drive Team", {"title": "Meeting Management"})
    frappe.db.delete("Drive File", {"title": ["in", [
        "Meeting Schedule", "Meeting", "Pre Meeting", "Drive - ji3qqqjnpi", "Meeting Management"
    ]]})

    # Delete Email Template
    frappe.db.delete("Email Template", {"subject": "MoM of Meeting"})

    # Delete Property Setters (optional cleanup)
    frappe.db.delete("Property Setter", {"module": "Meeting Management"})

    frappe.db.commit()
