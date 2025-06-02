// Copyright (c) 2023, FinByz Tech Pvt. Ltd. and contributors
// For license information, please see license.txt

var calculate_total_expense = function (frm) {
    var total_expense = flt(frm.doc.local_travel_expense) + flt(frm.doc.train_tickets) + flt(frm.doc.flight_ticket) + flt(frm.doc.food_expense) + flt(frm.doc.lodging_cost);
    frm.set_value("total_expense", total_expense);
};
frappe.ui.form.on("Meeting", "local_travel_expense", function (frm) {
    calculate_total_expense(frm);
});
frappe.ui.form.on("Meeting", "train_tickets", function (frm) {
    calculate_total_expense(frm);
});
frappe.ui.form.on("Meeting", "flight_ticket", function (frm) {
    calculate_total_expense(frm);
});
frappe.ui.form.on("Meeting", "food_expense", function (frm) {
    calculate_total_expense(frm);
});
frappe.ui.form.on("Meeting", "lodging_cost", function (frm) {
    calculate_total_expense(frm);
});

// Custom debounceValidate to debounce per field
const debounceTimers = {};
function debounceValidate(fieldname, callback, delay = 500) {
    if (debounceTimers[fieldname]) clearTimeout(debounceTimers[fieldname]);

    debounceTimers[fieldname] = setTimeout(() => {
        callback();
    }, delay);
}


frappe.ui.form.on('Meeting', {

    onload: function (frm) {
        $(document).on('mousedown', 'div[role="option"]', function (e) {
            const optionText = $(this).text().trim();

            if (optionText === "Create a new Address" && frappe.router.current_route[1] === "Meeting") {
                e.preventDefault();
                e.stopImmediatePropagation();

                frappe.ui.form.on('Address', {
                    refresh: function (address_frm) {
                        // Only run on new form
                        if (address_frm.is_new() && !address_frm.doc.links?.length) {
                            address_frm.set_value("address_type", "Meeting")
                            address_frm.set_value('links', [{
                                link_doctype: frm.doc.party_type,
                                link_name: frm.doc.party
                            }]);
                        }
                    }
                });
            }
        });

        // setTimeout(() => {
        //     if (frm.doc.email_template) {
        //         $('.html-toggle.btn-xs').hide();
        //         $('.ace-editor-target').hide();
        //         $('.html-preview').show();
        //     }
        // }, 300);
    },
    content_writer: function (frm) {
        if (frm.doc.content_writer) {
            frm.call(
                "share_task_with_user"
            )

        }
    },

    // meeting_address: function (frm) {

    //     if (frm.doc.meeting_address) {
    //         // Fetch the address details when the user selects a meeting address
    //         frappe.call({
    //             method: 'meeting_management.meeting_management.doctype.meeting.meeting.get_address_message',
    //             args: {
    //                 meeting_address: frm.doc.meeting_address
    //             },
    //             callback: function (r) {
    //                 if (r.message) {
    //                     frm.set_df_property('meeting_details', 'options', r.message);
    //                     frm.set_df_property("meeting_details", "hidden", 0)
    //                 }
    //             }
    //         });
    //     } else {
    //         frm.set_df_property('meeting_details', 'options', "");
    //         frm.set_df_property("meeting_details", "hidden", 1)
    //     }
    // },
    party_type(frm) {
        frm.set_value('party', '');
    },
    send_mail: function (frm) {

        if (frm.is_dirty()) {
            frappe.throw("Please Save the Current Document and Then Proceed again")
        }
        else {
            if (!frm.doc.email_id) {
                frappe.msgprint("Please update the contact's Email ID and reselect the contact to fetch it.");
                frm.scroll_to_field("contact_person");
                return;
            }


            frappe.call({
                method: 'frappe.client.get_list',
                args: {
                    doctype: 'Email Account',
                    filters: {
                        enable_outgoing: 1  // Only fetch Gmail accounts
                    },
                    fields: ['name', 'email_id']
                },
                callback: function (response) {
                    const emailAccounts = response.message;

                    if (emailAccounts.length === 0) {
                        frappe.msgprint('No Gmail email accounts found.');
                        return;
                    }

                    // Show dialog to select an email account
                    let dialog = new frappe.ui.Dialog({
                        title: 'Select Email Account',
                        fields: [
                            {
                                label: 'Email Account',
                                fieldname: 'email_account',
                                fieldtype: 'Link',
                                options: 'Email Account',
                                default: emailAccounts[0].name,  // Default to first available Gmail account
                                filters: {
                                    enable_outgoing: 1
                                },
                                read_only: 0
                            }
                        ],
                        primary_action_label: 'Send Mail',
                        primary_action: function () {
                            const selectedAccount = dialog.get_values().email_account;
                            if (!selectedAccount) {
                                frappe.msgprint('Please select an email account.');
                                return;
                            }
                            // Call backend method to send the invitation
                            frm.call('send_mail', { email_account: selectedAccount, email_template: frm.doc.email_template })
                                .then(() => {
                                    frappe.msgprint('Mail sent successfully!');
                                    dialog.hide();
                                })
                                .catch(err => {
                                    frappe.msgprint('Error: ' + err.message);
                                    dialog.hide();
                                });
                        }
                    });

                    dialog.show();
                }
            });
        }
    },

    // add_template: function (frm) {
    //     const email_template = frm.doc.email_template;  // Assuming email_template is a field in the form

    //     if (!email_template) {
    //         frappe.msgprint(__('Please select an email template first.'));
    //         return;
    //     }

    //     // Call the server-side method to fetch the template and inject data
    //     frappe.call({
    //         method: 'meeting_management.meeting_management.doctype.meeting.meeting.send_mail',
    //         args: {
    //             docname: frm.doc.name,
    //             email_template: email_template  // Pass the selected email template to the server
    //         },
    //         callback: function (r) {
    //             if (r.message) {
    //                 // Set the email content fetched from the template into the email_content field
    //                 frm.set_value('email_content', r.message);
    //             } else {
    //                 frappe.msgprint(__('Failed to fetch email template.'));
    //             }
    //         }
    //     });
    // },]
    email_template: function (frm) {
        // Hide the "Preview" button by class
        if (frm.doc.email_template) {
            $('.html-toggle.btn-xs').hide();
            $(".ace-editor-target").hide();
            $('.html-preview').show();
        }
    },
    validate: async function (frm) {

        if (frm.doc.meeting_status === "Close") {
            try {
                await confirmAction("Are you sure you want to close this Meeting?");
                // User confirmed, continue saving
            } catch (error) {
                frm.set_value('meeting_status', 'Open'); // Reset the status
            }
        }
    },

    refresh: function (frm) {

        frm.set_query("email_template", function () {
            return {
                filters: {
                    "custom_applicable_doctype": "Meeting",
                }
            }
        });
        setTimeout(() => {
            if (frm.doc.email_template) {
                $('.html-toggle.btn-xs').hide();
                $('.ace-editor-target').hide();
                $('.html-preview').show();
            }
        }, 300);

        frm.fields_dict.contact_date.datepicker.update({
            minDate: new Date(frappe.datetime.get_today()),
        });
        if (!frm.is_new()) {
            frappe.contacts.render_address_and_contact(frm);
            if (frm.doc.workflow_state != "Scheduled") {
                frm.set_df_property('meeting_from', 'read_only', 1);
                frm.set_df_property('meeting_to', 'read_only', 1);
            }
        } else {
            frappe.contacts.clear_address_and_contact(frm);
        }

        $('.btn-address').hide();


        frm.fields_dict.meeting_from.datepicker.update({
            minDate: new Date(frappe.datetime.get_today()),
        });
        frm.fields_dict.meeting_to.datepicker.update({
            minDate: new Date(frappe.datetime.get_today()),
        });

        frappe.call({
            method: "meeting_management.meeting_management.doctype.meeting.meeting.user_with_content_writer_role",
            callback: function (r) {
                if (r.message) {
                    frm.fields_dict["content_writer"].get_query = function () {
                        return {
                            filters: {
                                name: ["in", r.message.map(user => user.user_id)]
                            }
                        };
                    };
                }
            }
        });


        frm.trigger("meeting_address");

        frm.set_query("contact_person", function () {
            if (!frm.doc.party_type || !frm.doc.party) {
                return;
            }

            return {
                query: "frappe.contacts.doctype.contact.contact.contact_query",
                filters: {
                    link_doctype: frm.doc.party_type,
                    link_name: frm.doc.party
                }
            };
        });
        frm.fields_dict["meeting_company_representative"].grid.get_field("participate").get_query = function (doc, cdt, cdn) {
            let row = locals[cdt][cdn];

            if (row.participate_type === "Employee") {
                return {
                    filters: {
                        status: "Active"
                    }
                };
            }
            return {};
        };


        // if (frm.doc.workflow_state == "Meeting Rescheduled") {

        //     frm.add_custom_button(__("Reschedule Meeting"), function () {
        //         frappe.model.open_mapped_doc({
        //             method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.make_reschedule_meeting",
        //             frm: frm
        //         })
        //     })
        // }



        frm.fields_dict.meeting_address.get_query = function (doc) {
            return {
                query: 'frappe.contacts.doctype.address.address.address_query',
                filters: {
                    link_doctype: frm.doc.party_type,
                    link_name: frm.doc.party
                }
            }
        };


        if (frm.doc.workflow_state === "Approved" || frm.doc.workflow_state === "Meeting Rescheduled") {
            frm.set_df_property("contact_by", 'hidden', 0);
            frm.set_df_property("contact_date", 'hidden', 0);
            frm.set_df_property("sec_brk1", 'hidden', 0);
            frm.set_df_property("mom_details_section", 'hidden', 0)
            frm.set_df_property("contact_by", "reqd", 1);
            frm.set_df_property("contact_date", "reqd", 1);
            frm.set_df_property("next_meeting_from", "reqd", 1);
            frm.set_df_property("next_meeting_to", "reqd", 1);

        }
        if (frm.doc.workflow_state !== "Start Meeting") {
            frm.set_df_property("content_writer", 'hidden', 0);
            frm.set_df_property("content_writer", 'reqd', 1);
        }
    },
    next_meeting_to: function (frm) {
        // avoid triggering if already null
        if (!frm.doc.next_meeting_to) return;

        if (frm.doc.next_meeting_from) {
            debounceValidate("next_meeting_from", () => {
                if (frm.doc.next_meeting_from >= frm.doc.next_meeting_to) {
                    frm.set_value('next_meeting_to', null);
                    frappe.throw(__('Meeting To Time must be after Meeting From Time'));
                }
            })
        } else {
            frm.set_value('next_meeting_to', null);
            frappe.throw(__('Please select Next Meeting From Time first'));
        }
    },
    next_meeting_from: function (frm) {
        if (frm.doc.next_meeting_to) {
            debounceValidate("next_meeting_from", () => {
                if (frm.doc.next_meeting_from >= frm.doc.next_meeting_to) {
                    frm.set_value('next_meeting_from', null);
                    frappe.throw(__('Meeting From must be before Meeting To Time'));
                }
            });
        }
    },
    before_workflow_action: async function (frm) {
        const actionMessages = {
            "Meeting End": "Are you sure you want to End the Meeting?",
        };

        const selectedAction = frm.selected_workflow_action;
        const message = actionMessages[selectedAction] || `Are you sure you want to ${selectedAction}?`;

        return new Promise((resolve, reject) => {
            frappe.dom.unfreeze();
            frappe.confirm(`<b>${message}</b>`,
                () => resolve(),
                () => reject("❌ Action cancelled by user.")
            );
        });
    },



    meeting_from(frm) {
        if (frm.doc.meeting_from) {
            debounceValidate("meeting_from", () => {
                const now = frappe.datetime.str_to_obj(frappe.datetime.now_datetime());
                const from_time = frappe.datetime.str_to_obj(frm.doc.meeting_from);

                // Grace period: 60 seconds
                const grace_period_ms = 60 * 1000;

                if (from_time && (now - from_time > grace_period_ms)) {
                    frappe.msgprint(__('Meeting From DateTime cannot be in the past'));
                    frm.set_value('meeting_from', null);
                    return;
                }



                if (frm.doc.meeting_from && !frm.doc.meeting_to) {
                    const from_time = frappe.datetime.str_to_obj(frm.doc.meeting_from);
                    const today = frappe.datetime.str_to_obj(frappe.datetime.get_today());

                    const from_date = new Date(from_time).setHours(0, 0, 0, 0);
                    const today_date = new Date(today).setHours(0, 0, 0, 0);


                    if (from_date === today_date) {
                        const new_to = new Date(from_time);
                        new_to.setHours(new_to.getHours() + 1);
                        frm.set_value('meeting_to', frappe.datetime.get_datetime_as_string(new_to));
                    } else {
                        frm.set_value('meeting_from', null);
                        frappe.msgprint(__('Meeting From DateTime must be today'));
                    }
                }


                if (frm.doc.meeting_from && frm.doc.meeting_to) {
                    const from_date = new Date(frm.doc.meeting_from).toDateString();
                    const to_date = new Date(frm.doc.meeting_to).toDateString();

                    if (from_date !== to_date) {
                        frappe.msgprint(__('Meeting From and Meeting To must be on the same date'));
                        frm.set_value('meeting_from', null);
                    }
                    if (frm.doc.meeting_from >= frm.doc.meeting_to) {
                        frappe.msgprint(__('Meeting From DateTime must be before Meeting To DateTime'));
                        frm.set_value('meeting_from', null);
                    }
                }
            });
        }
    },

    meeting_to(frm) {
        if (frm.doc.meeting_to) {

            debounceValidate("meeting_to", () => {
                const now = frappe.datetime.str_to_obj(frappe.datetime.now_datetime());
                const to_time = frappe.datetime.str_to_obj(frm.doc.meeting_to);
                const from_time = frappe.datetime.str_to_obj(frm.doc.meeting_from);
                // Grace period: 60 seconds
                const grace_period_ms = 60 * 1000;

                if (to_time && (now - to_time > grace_period_ms)) {
                    frappe.msgprint(__('Meeting To DateTime cannot be in the past'));
                    frm.set_value('meeting_to', null);
                    return;
                }

                if (from_time && to_time) {
                    if (to_time <= from_time) {
                        frappe.msgprint(__('Meeting To DateTime must be after Meeting From DateTime'));
                        frm.set_value('meeting_to', null);
                        return;
                    }

                    const from_date = new Date(from_time).toDateString();
                    const to_date = new Date(to_time).toDateString();

                    if (from_date !== to_date) {
                        frappe.msgprint(__('Meeting From and Meeting To must be on the same date'));
                        frm.set_value('meeting_to', null);
                    }
                }
            });
        }
    },
    party: function (frm) {
        frm.trigger("get_party_details");
    },
    get_party_details: function (frm) {
        frappe.call({
            method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.get_party_details",
            args: {
                party: frm.doc.party,
                party_type: frm.doc.party_type
            },
            callback: function (r) {
                if (r.message) {
                    frm.set_value('contact_person', r.message.contact_person)
                    frm.set_value('contact', r.message.contact_display)
                    frm.set_value('email_id', r.message.contact_email)
                    frm.set_value('mobile_no', r.message.contact_mobile)
                    frm.set_value('organisation', r.message.company_name);
                    frm.set_value('meeting_address', r.message.customer_address)
                    // frm.set_value('meeting_details', r.message.address_display)
                }
            }
        })
    },
    set_link_documents: function (frm) {
        if (frm.doc.party) {
            if (frm.doc.party_type == "Lead") {
                frm.set_value("lead", frm.doc.party)
            }
            else if (frm.doc.party_type == "Customer") {
                frm.set_value("customer", frm.doc.party)
            }
            else if (frm.doc.party_type == "Opportunity") {
                frm.set_value("opportunity", frm.doc.party)
            }
        }
    },
    total_kms: function (frm) {
        if ((frappe.meta.get_docfield("Meeting", "total_kms")) && (frappe.meta.get_docfield("Meeting", "rate_per_km"))) {
            frm.set_value('local_travel_expense', flt(frm.doc.total_kms) * flt(frm.doc.rate_per_km))
        }
    },
    rate_per_km: function (frm) {
        if ((frappe.meta.get_docfield("Meeting", "total_kms")) && (frappe.meta.get_docfield("Meeting", "rate_per_km"))) {
            frm.set_value('local_travel_expense', flt(frm.doc.total_kms) * flt(frm.doc.rate_per_km))
        }
    },
    meeting_arranged_by: function (frm) {
        if (frm.doc.meeting_arranged_by) {
            frappe.call({
                method: "frappe.client.get_value",
                args: {
                    doctype: "Employee",
                    filters: {
                        user_id: frm.doc.meeting_arranged_by
                    },
                    fieldname: "name"
                },
                callback: function (r) {
                    if (r.message) {
                        frm.set_value('employee', r.message.name);
                    } else {
                        frappe.msgprint("No Employee found for selected user.");
                        frm.set_value('employee', null);
                    }
                }
            });
        } else {
            frm.set_value('employee', null);
        }
    },

});



frappe.ui.form.on('Meeting Actionable', {
    create_task: function (frm, cdt, cdn) {
        const row = locals[cdt][cdn];
        if (!row.task_id) {
            let dialog = new frappe.ui.Dialog({
                title: 'Create Task',
                fields: [
                    {
                        label: 'Subject',
                        fieldname: 'subject_type',
                        fieldtype: 'Select',
                        options: ['Discussion', 'Conclusion'],
                        reqd: 1,
                    },
                    {
                        label: 'Employee',
                        fieldname: 'employee',
                        fieldtype: 'Link',
                        options: 'Employee',
                        reqd: 1,
                        get_query: function () {
                            return {
                                filters: {
                                    status: "Active"
                                }
                            };
                        }
                    },
                    {
                        label: 'Expected End Date',
                        fieldname: 'expected_end_date',
                        fieldtype: 'Date',
                        reqd: 1,
                    },
                ],
                primary_action_label: 'Create Task',
                primary_action: function (values) {
                    // Validate and set the task subject
                    let task_subject = '';
                    if (values.subject_type === 'Discussion') {
                        if (row.actionable && row.actionable.trim()) {
                            task_subject = row.actionable;
                            frappe.model.set_value(cdt, cdn, 'task_create_type', 'Discussion');
                            frm.save();

                        } else {
                            frappe.msgprint(__('Please add a Discussion before selecting it for task creation.'));
                            return;
                        }
                    } else if (values.subject_type === 'Conclusion') {
                        if (row.conclusion && row.conclusion.trim()) {
                            task_subject = row.conclusion;
                            frappe.model.set_value(cdt, cdn, 'task_create_type', 'Conclusion');
                            frm.save();


                        } else {
                            frappe.msgprint(__('Please add a Conclusion before selecting it for task creation.'));
                            return;
                        }
                    }

                    // Ensure all required fields are filled
                    if (task_subject && values.employee && values.expected_end_date) {
                        frappe.call({
                            method: 'meeting_management.meeting_management.doctype.meeting.meeting.create_task',
                            args: {
                                actionable: task_subject,
                                responsible: values.employee,
                                exp_start_date: frappe.datetime.now_date(),
                                exp_end_date: values.expected_end_date,
                                actionable_row_id: row.name,
                                meeting_name: frm.doc.name
                            },
                            callback: function (response) {
                                // if (response.message === 'exists') {
                                //     frappe.msgprint(__('A task for this row already exists.'));
                                if (response.message === 'created') {
                                    frappe.msgprint(__('Task created successfully!'));

                                    // Refresh the child table to show the updated task ID
                                    frm.refresh_field('actionables');
                                }
                            }
                        });

                        // Close the dialog
                        dialog.hide();
                    } else {
                        frappe.msgprint(__('Please fill all required fields before creating the task.'));
                    }
                }
            });

            dialog.show();
        } else {
            frappe.msgprint(__('A task for this row already exists.'));
        }

    },
    create_meeting: function (frm, cdt, cdn) {

        let child = locals[cdt][cdn];
        if (!child.meeting_id) {
            frappe.call({
                method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.agenda_to_meeting",
                args: {
                    source_name: frm.doc.name,
                    meeting_agenda: child.meeting_agenda
                },
                callback: function (response) {
                    if (response.message) {
                        frappe.model.sync(response.message);
                        frappe.set_route("Form", response.message.doctype, response.message.name);
                    }
                }
            });
        } else {
            frappe.msgprint(__('A meeting for this row already exists.'));
            return;
        }
    }


});



frappe.ui.form.on('Meeting Company Representative', {
    participate_type: function (frm, cdt, cdn) {
        frappe.model.set_value(cdt, cdn, 'participate', '');
    },

    participate: function (frm, cdt, cdn) {
        let row = locals[cdt][cdn];

        if (!row.participate_type || !row.participate) {
            frappe.model.set_value(cdt, cdn, 'participate_name', '');
            return;
        }

        if (row.participate_type === "Employee") {
            frappe.db.get_doc('Employee', row.participate).then(doc => {
                frappe.model.set_value(cdt, cdn, 'participate_name', doc.employee_name || '');
            });
        } else if (row.participate_type === "Meeting Participant") {
            frappe.db.get_doc('Meeting Participant', row.participate).then(doc => {
                frappe.model.set_value(cdt, cdn, 'participate_name', doc.participate_name || '');
            });
        }
    }
});


frappe.ui.form.on('Meeting Actionable', {
    // Triggered when a row is added to the table
    actionables_add: function (frm, cdt, cdn) {
        let row = locals[cdt][cdn];

        if (frm.doc.meeting_from) {
            const meetingDate = frappe.datetime.str_to_obj(frm.doc.meeting_from).toISOString().split("T")[0];

            // Set only if date is not set already
            if (!row.date) {
                frappe.model.set_value(cdt, cdn, 'date', meetingDate);
            }
        }
    }
});


function confirmAction(message) {
    return new Promise((resolve, reject) => {
        frappe.dom.unfreeze(); // Ensure UI is not frozen (in case a freeze was applied before)
        frappe.confirm(
            `<b>${message}</b>`,
            () => resolve(true), // User clicked "Yes"
            () => reject() // User clicked "No"
        );
    });
}
