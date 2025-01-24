// Copyright (c) 2025, Finbyz Tech PVT LTD and contributors
// For license information, please see license.txt

frappe.query_reports["Contact Person Meeting Summary"] = {
    "filters": [
        {
            "fieldname": "from_date",
            "label": __("From Date"),
            "fieldtype": "Date",
        },
        {
            "fieldname": "to_date",
            "label": __("To Date"),
            "fieldtype": "Date",
        },
        {
            "fieldname": "contact_person",
            "label": __("Contact Person"),
            "fieldtype": "Link",
            "options": "Contact",
            "get_query": function() {
                return {
                    "filters": {
                        "name": ["in", getContactPersonList()]  // Filter contacts based on meetings
                    }
                };
            }
        },
        {
            "fieldname": "meeting_arranged_by",  
            "label": __("Meeting Arranged By"),
            "fieldtype": "Link",
            "options": "User", 
            "get_query": function() {
                return {
                    "filters": {
                        "name": ["in", getMeetingArrangedByList()]  // Filter users who arranged meetings
                    }
                };
            }
        },
        {
            "fieldname": "workflow_state",  // New filter for status
            "label": __("Status"),
            "fieldtype": "Select",
            "options": ["", "Meeting Schedule", "Meeting Done", "Approval Pending", "Approved", "Rejected"],  // Predefined options
            "default": "",  
        },
    ]
};

// Fetch Contact Person List from Meeting doctype
function getContactPersonList() {
    let contactPersonList = [];
    frappe.call({
        method: "frappe.client.get_list",
        args: {
            doctype: "Meeting",
            fields: ["contact_person"],
            filters: {
                contact_person: ["is", "set"]
            }
        },
        async: false,  // Synchronous call to ensure data is fetched before returning
        callback: function(response) {
            if (response && response.message) {
                contactPersonList = response.message.map(row => row.contact_person);
            }
        }
    });
    return contactPersonList;
}

// Fetch Meeting Arranged By List from Meeting doctype
function getMeetingArrangedByList() {
    let arrangedByList = [];
    frappe.call({
        method: "frappe.client.get_list",
        args: {
            doctype: "Meeting",
            fields: ["meeting_arranged_by"],
            filters: {
                meeting_arranged_by: ["is", "set"]
            }
        },
        async: false,  // Synchronous call to ensure data is fetched before returning
        callback: function(response) {
            if (response && response.message) {
                arrangedByList = response.message.map(row => row.meeting_arranged_by);
            }
        }
    });
    return arrangedByList;
}
