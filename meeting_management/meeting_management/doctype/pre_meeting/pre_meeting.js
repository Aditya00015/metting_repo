// Copyright (c) 2025, Finbyz Tech PVT LTD and contributors
// For license information, please see license.txt

frappe.ui.form.on("Pre Meeting", {
    onload: function (frm) {

        frm.set_query('state', function () {
            return {
                filters: {
                    'country': frm.doc.country
                }
            };
        });

        frm.set_query('district', function () {
            return {
                filters: {
                    'state': frm.doc.state
                }
            };
        });
    },
    // before_save: function (frm) {
    //     console.log("object");
    //     if (frm.doc.meeting_address) {
    //         // Fetch and set meeting details when an address is selected
    //         frappe.call({
    //             method: 'meeting_management.meeting_management.doctype.meeting.meeting.get_address_message',
    //             args: {
    //                 meeting_address: frm.doc.meeting_address
    //             },
    //             callback: function (r) {
    //                 frm.set_value('meeting_details', r.message);
    //             }
    //         });
    //     } else {
    //         // Clear meeting_details when the address is removed
    //         frm.set_value('meeting_details', '');
    //     }
    // },
    meeting_address: function (frm) {
        if (frm.doc.meeting_address) {
            // Fetch the address details when the user selects a meeting address
            frappe.call({
                method: 'meeting_management.meeting_management.doctype.meeting.meeting.get_address_message',
                args: {
                    meeting_address: frm.doc.meeting_address
                },
                callback: function (r) {
                    if (r.message) {
                        frm.set_df_property('meeting_details', 'options', r.message);
                        frm.set_df_property("meeting_details", "hidden", 0)
                    }
                }
            });
        } else {
            frm.set_df_property('meeting_details', 'options', "");
            frm.set_df_property("meeting_details", "hidden", 1)
        }
    },
    party: function (frm) {
        frm.trigger("get_party_details");

        // if (frm.doc.party_type != 'Contact') {
        //     frm.fields_dict.meeting_address.get_query = function (doc) {
        //         return {
        //             query: 'frappe.contacts.doctype.address.address.address_query',
        //             filters: {
        //                 link_doctype: frm.doc.party_type,
        //                 link_name: frm.doc.party
        //             }
        //         }
        //     };
        // } else {

        //     // Fetch 'Links' child table data from Contact doctype
        //     frappe.call({
        //         method: 'frappe.client.get',
        //         args: {
        //             doctype: 'Contact',
        //             name: frm.doc.party
        //         },
        //         callback: function (response) {
        //             const contact = response.message;
        //             if (contact && contact.links.length > 0) {
        //                 const dynamicLinks = contact.links.map(link => ({
        //                     link_doctype: link.link_doctype,
        //                     link_name: link.link_name
        //                 }));
        //                 // Apply dynamic links as filters for Address
        //                 frm.fields_dict.meeting_address.get_query = function (doc) {
        //                     return {
        //                         query: 'frappe.contacts.doctype.address.address.address_query',
        //                         filters: dynamicLinks[0]
        //                     };
        //                 };
        //             } else {
        //                 console.log("No links found in the Contact's child table.");
        //             }
        //         }
        //     });

        // }
    },
    get_party_details: function (frm) {
        frappe.call({
            method: "meeting_management.meeting_management.doctype.meeting_schedule.meeting_schedule.get_party_details",
            args: {
                party: frm.doc.party,
                party_type: frm.doc.party_type
            },
            callback: function (r) {
                console.log(r.message);
                if (r.message) {
                    frm.set_value('contact', r.message.contact_person)
                    frm.set_value('contact_person_name', r.message.contact_display)
                    frm.set_value('email_id', r.message.contact_email)
                    frm.set_value('mobile_no', r.message.contact_mobile)
                    frm.set_value('organisation', r.message.organisation);
                    frm.set_value('meeting_address', r.message.customer_address)
                    frm.set_value('meeting_details', r.message.address_display)
                }
            }
        })
    },
    refresh: function (frm) {
        frm.trigger("meeting_address");

        frm.fields_dict.contact.get_query = function (doc) {
            return {
                query: 'frappe.contacts.doctype.contact.contact.contact_query',
                filters: {
                    link_doctype: frm.doc.party_type,
                    link_name: frm.doc.party
                }
            }
        };


        // if (frm.doc.meeting_address) {
        //     // Fetch the address details when the user selects a meeting address
        //     frappe.call({
        //         method: 'meeting_management.meeting_management.doctype.meeting.meeting.get_address_message',
        //         args: {
        //             meeting_address: frm.doc.meeting_address
        //         },
        //         callback: function (r) {
        //             if (r.message) {
        //                 frm.set_df_property('meeting_details', 'options', r.message);
        //             } else {
        //                 frm.set_df_property('meeting_details', 'options', "No address details available.");
        //             }
        //         }
        //     });
        // } else {
        //     // Clear the HTML field when meeting_address is removed
        //     frm.set_df_property('meeting_details', 'options', "");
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
        // if (frm.doc.party_type != 'Contact') {
        // } else {
        //     // Fetch 'Links' child table data from Contact doctype
        //     frappe.call({    
        //         method: 'frappe.client.get',
        //         args: {
        //             doctype: 'Contact',
        //             name: frm.doc.party
        //         },
        //         callback: function (response) {
        //             const contact = response.message;
        //             if (contact && contact.links.length > 0) {
        //                 const dynamicLinks = contact.links.map(link => ({
        //                     link_doctype: link.link_doctype,
        //                     link_name: link.link_name
        //                 }));
        //                 // Apply dynamic links as filters for Address
        //                 frm.fields_dict.meeting_address.get_query = function (doc) {
        //                     return {
        //                         query: 'frappe.contacts.doctype.address.address.address_query',
        //                         filters: dynamicLinks[0]
        //                     };
        //                 };
        //             } else {
        //                 console.log("No links found in the Contact's child table.");
        //             }
        //         }
        //     });

        // }




    },

});
