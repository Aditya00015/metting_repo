// Copyright (c) 2025, Finbyz Tech PVT LTD and contributors
// For license information, please see license.txt

let debounceTimers = {};

function debounceValidate(fieldname, callback, delay = 500) {
    if (debounceTimers[fieldname]) clearTimeout(debounceTimers[fieldname]);

    debounceTimers[fieldname] = setTimeout(() => {
        callback();
    }, delay);
}


frappe.ui.form.on("Pre Meeting", {


    onload: function (frm) {
        if (!frm.doc.__islocal && !frm._discussion_synced) {
            frappe.call({
                method: 'meeting_management.meeting_management.doctype.pre_meeting.pre_meeting.sync_meeting_discussion',
                args: { docname: frm.doc.name },
                callback: function () {
                    frm._discussion_synced = true;
                    frm.reload_doc();
                }
            });
        }

        $(document).on('mousedown', 'div[role="option"]', function (e) {
            const optionText = $(this).text().trim();

            if (optionText === "Create a new Address" && frappe.router.current_route[1] === "Pre Meeting") {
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
                    frm.set_value('contact', r.message.contact_person)
                    frm.set_value('contact_person_name', r.message.contact_display)
                    frm.set_value('email_id', r.message.contact_email)
                    frm.set_value('mobile_no', r.message.contact_mobile)
                    frm.set_value('organisation', r.message.company_name);
                    frm.set_value('meeting_address', r.message.customer_address)
                    // frm.set_value('meeting_details', r.message.address_display)
                }
            }
        })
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
    refresh: function (frm) {

        if (!frm.is_new()) {
        frappe.contacts.render_address_and_contact(frm);
        // Disable after insert
            frm.set_df_property('pre_meeting_agenda', 'read_only', 1);
            frm.set_df_property('party_type', 'read_only', 1);
            frm.set_df_property('party', 'read_only', 1);
            frm.set_df_property('meeting_type', 'read_only', 1);
            frm.set_df_property('meeting_source', 'read_only', 1);
            frm.set_df_property('reference_name', 'read_only', 1);
            frm.set_df_property('Company', 'read_only', 1);
            frm.set_df_property('organisation', 'read_only', 1);
            frm.set_df_property('virtual_id', 'read_only', 1);
            frm.set_df_property('meeting_location_section', 'read_only', 1);
            frm.set_df_property('meeting_arranged_by', 'read_only', 1);
            frm.set_df_property('contact', 'read_only', 1);
            frm.set_df_property('company', 'read_only', 1);
            frm.set_df_property('meeting_location', 'read_only', 1);
            frm.set_df_property('meeting_address', 'read_only', 1);
            frm.set_df_property('address_html', 'read_only', 1);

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
        frm.trigger("meeting_address");

        frm.fields_dict.contact.get_query = function (doc) {

            if (!frm.doc.party_type || !frm.doc.party) {
                return;
            }

            return {
                query: 'frappe.contacts.doctype.contact.contact.contact_query',
                filters: {
                    link_doctype: frm.doc.party_type,
                    link_name: frm.doc.party
                }
            }
        };

        frm.fields_dict.meeting_address.get_query = function (doc) {
            return {
                query: 'frappe.contacts.doctype.address.address.address_query',
                filters: {
                    link_doctype: frm.doc.party_type,
                    link_name: frm.doc.party
                }
            }
        };
    },
    meeting_from(frm) {
        debounceValidate("meeting_from", () => {
            const now = frappe.datetime.str_to_obj(frappe.datetime.now_datetime());
            const from_time = frappe.datetime.str_to_obj(frm.doc.meeting_from);

            // Allow a grace period of 60 seconds
            const grace_period_ms = 60 * 1000;

            if (from_time && (now - from_time > grace_period_ms)) {
                frappe.msgprint(__('Meeting From DateTime cannot be in the past'));
                frm.set_value('meeting_from', null);
                return;
            }

            if (frm.doc.meeting_from && !frm.doc.meeting_to) {
                const new_to = new Date(from_time);
                new_to.setHours(new_to.getHours() + 1);
                frm.set_value('meeting_to', frappe.datetime.get_datetime_as_string(new_to));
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
    },
    party_type(frm) {
        frm.set_value('party', '');
    },

    meeting_to(frm) {
        debounceValidate("meeting_to", () => {
            const now = frappe.datetime.now_datetime();
            const to_time = frappe.datetime.str_to_obj(frm.doc.meeting_to);

            const grace_period_ms = 60 * 1000;

            if (to_time && (now - to_time > grace_period_ms)) {
                frappe.msgprint(__('Meeting To DateTime cannot be in the past'));
                frm.set_value('meeting_from', null);
                return;
            }



            if (frm.doc.meeting_to && frm.doc.meeting_from) {
                if (frm.doc.meeting_to <= frm.doc.meeting_from) {
                    frappe.msgprint(__('Meeting To DateTime must be after Meeting From DateTime'));
                    frm.set_value('meeting_to', null);
                    return;
                }

                const from_date = new Date(frm.doc.meeting_from).toDateString();
                const to_date = new Date(frm.doc.meeting_to).toDateString();

                if (from_date !== to_date) {
                    frappe.msgprint(__('Meeting From and Meeting To must be on the same date'));
                    frm.set_value('meeting_to', null);
                }
            }
        });
    },

});

frappe.ui.form.on('Pre Meeting Agenda', {
    // Triggered when a row is added to the table
    meeting_agendas_add: function(frm, cdt, cdn) {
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

